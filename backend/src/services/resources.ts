import { randomUUID } from 'node:crypto';
import type { JsonStore } from '../data/store.js';
import type { Categoria, DeepReadonly, Recurso } from '../types/domain.js';
import type { AuthContext, AuthService } from './auth.js';
import type { ImageStorage, StoredImage } from './storage.js';
import { validateImage } from './storage.js';
import type { CreateCategoryInput, CreateResourceInput, ResourceFilters, UpdateCategoryInput, UpdateResourceInput } from '../validators/resources.js';
import { HttpError } from '../utils/http.js';
import { recordAudit } from './audit.js';

const normalized = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export class ResourcesService {
  constructor(private readonly store: JsonStore, private readonly auth: AuthService, private readonly storage: ImageStorage) {}

  private async authorize(actor: AuthContext): Promise<void> {
    const current = await this.auth.authenticate(actor.accessToken);
    if (current.profile.id !== actor.profile.id || (current.user.role !== 'administrador' && !current.user.can_manage_catalog)) {
      throw new HttpError(403, 'SIN_PERMISO', 'Se requiere el rol administrador.');
    }
  }

  categories(admin = false) { return this.store.read('categorias').filter((category) => admin || category.activo); }

  list(filters: ResourceFilters, admin = false) {
    const categoryIds = new Set(this.categories().map((category) => category.id));
    return this.store.read('recursos').filter((resource) => {
      const visible = resource.activo && resource.estado !== 'inactivo' && categoryIds.has(resource.id_categoria);
      const available = visible && resource.estado === 'disponible' && resource.cantidad_disponible > 0;
      return (admin || visible) && (!filters.tipo || resource.tipo === filters.tipo) &&
        (!filters.categoria || resource.id_categoria === filters.categoria) &&
        (filters.disponible === undefined || filters.disponible === available) &&
        (!filters.q || normalized(`${resource.nombre} ${resource.descripcion} ${resource.ubicacion}`).includes(normalized(filters.q)));
    });
  }

  get(id: string, admin = false): DeepReadonly<Recurso> {
    const resource = this.store.read('recursos').find((row) => row.id === id);
    if (!resource || (!admin && (!resource.activo || resource.estado === 'inactivo' ||
      !this.store.read('categorias').some((category) => category.id === resource.id_categoria && category.activo)))) {
      throw new HttpError(404, 'RECURSO_NO_ENCONTRADO', 'El recurso no existe o no está publicado.');
    }
    return resource;
  }

  private categoryFor(id: string, tipo: Recurso['tipo']): void {
    const category = this.store.read('categorias').find((row) => row.id === id);
    if (!category || !category.activo) throw new HttpError(409, 'CATEGORIA_NO_DISPONIBLE', 'Selecciona una categoría activa.');
    if (category.tipo !== tipo) throw new HttpError(409, 'CATEGORIA_INCOMPATIBLE', 'La categoría debe corresponder al tipo de recurso.');
  }

  private ensureNoActiveUse(id: string): void {
    const reservation = this.store.read('reservas').some((row) => row.id_recurso === id && ['pendiente', 'aprobada', 'en_curso'].includes(row.estado));
    const loan = this.store.read('prestamos').some((row) => ['pendiente', 'autorizado', 'entregado'].includes(row.estado) &&
      row.items.some((item) => item.id_recurso === id));
    if (reservation || loan) throw new HttpError(409, 'RECURSO_EN_USO', 'Resuelve las reservas o préstamos activos antes de retirar el recurso.');
  }

  async createResource(actor: AuthContext, input: CreateResourceInput) {
    return this.store.transaction(['recursos', 'auditoria'], async (draft) => {
      const rows = draft.recursos;
      await this.authorize(actor);
      this.categoryFor(input.id_categoria, input.tipo);
      const timestamp = new Date().toISOString();
      const resource: Recurso = { ...input, id: randomUUID(), cantidad_disponible: input.cantidad_total,
        imagen_url: null, created_at: timestamp, updated_at: timestamp };
      rows.push(resource);
      recordAudit(draft.auditoria, actor.profile.id, 'recurso_creado', 'recurso', resource.id, { estado_actual: resource.estado }, timestamp);
      return structuredClone(resource);
    });
  }

  async updateResource(actor: AuthContext, id: string, input: UpdateResourceInput) {
    return this.store.transaction(['recursos', 'auditoria'], async (draft) => {
      const rows = draft.recursos;
      await this.authorize(actor);
      const current = rows.find((row) => row.id === id);
      if (!current) throw new HttpError(404, 'RECURSO_NO_ENCONTRADO', 'El recurso no existe.');
      if (input.tipo !== current.tipo) throw new HttpError(409, 'TIPO_RECURSO_INMUTABLE', 'Crea otro recurso para utilizar un tipo diferente.');
      this.categoryFor(input.id_categoria, input.tipo);
      if ((input.activo === false && current.activo) ||
        (input.estado !== undefined && input.estado !== 'disponible' && current.estado === 'disponible')) this.ensureNoActiveUse(id);
      if (current.tipo === 'espacio' && this.store.read('reservas').some((row) => row.id_recurso === id &&
        ['pendiente', 'aprobada', 'en_curso'].includes(row.estado) && row.asistentes_estimados > input.capacidad)) {
        throw new HttpError(409, 'CAPACIDAD_EN_USO', 'La capacidad no puede ser menor a la de las reservas activas.');
      }
      const previous = current.estado;
      Object.assign(current, input, { updated_at: new Date().toISOString() });
      recordAudit(draft.auditoria, actor.profile.id, 'recurso_actualizado', 'recurso', id,
        { campos: Object.keys(input), estado_anterior: previous, estado_actual: current.estado }, current.updated_at);
      return structuredClone(current);
    });
  }

  async deactivateResource(actor: AuthContext, id: string) {
    return this.store.transaction(['recursos', 'auditoria'], async (draft) => {
      const rows = draft.recursos;
      await this.authorize(actor);
      const current = rows.find((row) => row.id === id);
      if (!current) throw new HttpError(404, 'RECURSO_NO_ENCONTRADO', 'El recurso no existe.');
      this.ensureNoActiveUse(id);
      const previous = current.estado;
      current.activo = false;
      current.estado = 'inactivo';
      current.updated_at = new Date().toISOString();
      recordAudit(draft.auditoria, actor.profile.id, 'recurso_retirado', 'recurso', id,
        { estado_anterior: previous, estado_actual: 'inactivo' }, current.updated_at);
      return structuredClone(current);
    });
  }

  private validateCategory(input: CreateCategoryInput | UpdateCategoryInput, id?: string): void {
    if (this.store.read('categorias').some((row) => row.id !== id && row.tipo === input.tipo && normalized(row.nombre) === normalized(input.nombre))) {
      throw new HttpError(409, 'CATEGORIA_DUPLICADA', 'Ya existe una categoría de ese tipo con el mismo nombre.');
    }
    if (!id) return;
    const current = this.store.read('categorias').find((row) => row.id === id);
    const references = this.store.read('recursos').filter((row) => row.id_categoria === id);
    if (current?.tipo !== input.tipo && references.length) throw new HttpError(409, 'CATEGORIA_EN_USO', 'No se puede cambiar el tipo de una categoría con recursos asociados.');
    if (input.activo === false && references.some((row) => row.activo)) {
      throw new HttpError(409, 'CATEGORIA_EN_USO', 'Retira primero los recursos activos de esta categoría.');
    }
  }

  async createCategory(actor: AuthContext, input: CreateCategoryInput) {
    return this.store.transaction(['categorias', 'auditoria'], async (draft) => {
      const rows = draft.categorias;
      await this.authorize(actor);
      this.validateCategory(input);
      const category: Categoria = { id: randomUUID(), ...input };
      rows.push(category);
      recordAudit(draft.auditoria, actor.profile.id, 'categoria_creada', 'categoria', category.id, {});
      return structuredClone(category);
    });
  }

  async updateCategory(actor: AuthContext, id: string, input: UpdateCategoryInput) {
    return this.store.transaction(['categorias', 'auditoria'], async (draft) => {
      const rows = draft.categorias;
      await this.authorize(actor);
      const category = rows.find((row) => row.id === id);
      if (!category) throw new HttpError(404, 'CATEGORIA_NO_ENCONTRADA', 'La categoría no existe.');
      this.validateCategory(input, id);
      const previous = category.activo ? 'activo' : 'inactivo';
      Object.assign(category, input);
      recordAudit(draft.auditoria, actor.profile.id, 'categoria_actualizada', 'categoria', id,
        { campos: Object.keys(input), estado_anterior: previous, estado_actual: category.activo ? 'activo' : 'inactivo' });
      return structuredClone(category);
    });
  }

  async deactivateCategory(actor: AuthContext, id: string) {
    return this.store.transaction(['categorias', 'auditoria'], async (draft) => {
      const rows = draft.categorias;
      await this.authorize(actor);
      const category = rows.find((row) => row.id === id);
      if (!category) throw new HttpError(404, 'CATEGORIA_NO_ENCONTRADA', 'La categoría no existe.');
      this.validateCategory({ nombre: category.nombre, tipo: category.tipo, activo: false }, id);
      category.activo = false;
      recordAudit(draft.auditoria, actor.profile.id, 'categoria_retirada', 'categoria', id, { estado_actual: 'inactivo' });
      return structuredClone(category);
    });
  }

  async setImage(actor: AuthContext, id: string, file: { buffer: Buffer; mimetype: string }) {
    const image = validateImage(file.buffer, file.mimetype);
    let uploaded: StoredImage | undefined;
    let previous: string | null = null;
    const resource = await this.store.transaction(['recursos', 'auditoria'], async (draft) => {
      const rows = draft.recursos;
      await this.authorize(actor);
      const current = rows.find((row) => row.id === id);
      if (!current) throw new HttpError(404, 'RECURSO_NO_ENCONTRADO', 'El recurso no existe.');
      previous = current.imagen_url;
      uploaded = await this.storage.upload(id, image);
      current.imagen_url = uploaded.url;
      current.updated_at = new Date().toISOString();
      recordAudit(draft.auditoria, actor.profile.id, 'imagen_recurso_actualizada', 'recurso', id, {}, current.updated_at);
      return structuredClone(current);
    }, async () => {
      if (!uploaded) return;
      try { await this.storage.remove(uploaded.path); }
      catch { throw new HttpError(503, 'COMPENSACION_PENDIENTE', 'No se pudo limpiar la imagen nueva tras fallar el guardado del recurso.'); }
    });
    if (previous) {
      const oldPath = this.storage.managedPath(previous, id);
      if (oldPath) await this.storage.remove(oldPath).catch(() => { console.warn('Storage: no se pudo eliminar una imagen reemplazada.'); });
    }
    return resource;
  }
}
