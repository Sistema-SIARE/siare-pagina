import { useEffect, useState, type FormEvent } from 'react';
import { Building2, CheckCircle2, ImageUp, Plus, Tag } from 'lucide-react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.js';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { FormDialog } from '../../components/ui/FormDialog.js';
import {
  useAdminCategories, useAdminResources, useCreateAdminCategory, useCreateAdminResource,
  useDeactivateAdminCategory, useDeactivateAdminResource, useUpdateAdminCategory,
  useUpdateAdminResource, useUploadResourceImage,
} from '../../hooks/useAdmin.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { apiError } from '../../services/api.js';
import type { Category, Resource, ResourceType } from '../../types/index.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function AdminResources() {
  const [tab, setTab] = useState<'resources' | 'categories'>('resources');
  const [tipoFilter, setTipoFilter] = useState<ResourceType | ''>('');
  const [qFilter, setQFilter] = useState('');
  const debouncedQ = useDebouncedValue(qFilter);

  const categoriesQuery = useAdminCategories();
  const resourcesQuery = useAdminResources({ tipo: tipoFilter || undefined, q: debouncedQ.trim() || undefined });
  const createResource = useCreateAdminResource();
  const updateResource = useUpdateAdminResource();
  const deactivateResource = useDeactivateAdminResource();
  const uploadImage = useUploadResourceImage();
  const createCategory = useCreateAdminCategory();
  const updateCategory = useUpdateAdminCategory();
  const deactivateCategory = useDeactivateAdminCategory();

  const [resModal, setResModal] = useState<{ mode: 'create' | 'edit'; target?: Resource } | null>(null);
  const [rNombre, setRNombre] = useState('');
  const [rDesc, setRDesc] = useState('');
  const [rTipo, setRTipo] = useState<ResourceType>('espacio');
  const [rCat, setRCat] = useState('');
  const [rUbicacion, setRUbicacion] = useState('');
  const [rCapacidad, setRCapacidad] = useState('0');
  const [rTotal, setRTotal] = useState('1');
  const [rEstado, setREstado] = useState<Resource['estado']>('disponible');
  const [rActivo, setRActivo] = useState(true);
  const [rError, setRError] = useState<string | null>(null);

  const [imgTarget, setImgTarget] = useState<Resource | null>(null);
  const [imgFile, setImgFile] = useState<File | null>(null);
  const [imgPreview, setImgPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!imgFile || !ALLOWED_IMAGE_TYPES.has(imgFile.type) || imgFile.size > MAX_IMAGE_BYTES) { setImgPreview(null); return; }
    const url = URL.createObjectURL(imgFile); setImgPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imgFile]);
  const [imgError, setImgError] = useState<string | null>(null);

  const [catModal, setCatModal] = useState<{ mode: 'create' | 'edit'; target?: Category } | null>(null);
  const [cNombre, setCNombre] = useState('');
  const [cTipo, setCTipo] = useState<ResourceType>('espacio');
  const [cActivo, setCActivo] = useState(true);
  const [cError, setCError] = useState<string | null>(null);

  const [retireRes, setRetireRes] = useState<Resource | null>(null);
  const [retireCat, setRetireCat] = useState<Category | null>(null);
  const [retireError, setRetireError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const categories = categoriesQuery.data ?? [];
  const resources = resourcesQuery.data ?? [];
  const categoryMap = new Map(categories.map((item) => [item.id, item.nombre]));

  function openResourceModal(mode: 'create' | 'edit', target?: Resource) {
    setResModal({ mode, target });
    const nextType = target?.tipo ?? 'espacio';
    const matchingCats = categories.filter((c) => c.tipo === nextType && c.activo);
    setRNombre(target?.nombre ?? '');
    setRDesc(target?.descripcion ?? '');
    setRTipo(nextType);
    setRCat(target?.id_categoria ?? matchingCats[0]?.id ?? '');
    setRUbicacion(target?.ubicacion ?? '');
    setRCapacidad(String(target?.capacidad ?? 0));
    setRTotal(String(target?.cantidad_total ?? 1));
    setREstado(target?.estado ?? 'disponible');
    setRActivo(target?.activo ?? true);
    setRError(null);
  }

  async function submitResource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resModal) return;
    const cap = Number(rCapacidad);
    const tot = Number(rTotal);
    if (!rNombre.trim() || !rUbicacion.trim() || !rCat) {
      setRError('Nombre, ubicación y categoría son obligatorios.');
      return;
    }
    if (!Number.isInteger(cap) || cap < 0) {
      setRError('La capacidad debe ser un entero igual o mayor que cero.');
      return;
    }
    setRError(null);
    try {
      if (resModal.mode === 'create') {
        if (!Number.isInteger(tot) || tot < 1 || (rTipo === 'espacio' && tot !== 1)) {
          setRError(rTipo === 'espacio' ? 'Un espacio siempre tiene cantidad total igual a 1.' : 'La cantidad total debe ser al menos 1.');
          return;
        }
        await createResource.mutateAsync({
          nombre: rNombre.trim(), descripcion: rDesc.trim(), tipo: rTipo, id_categoria: rCat,
          ubicacion: rUbicacion.trim(), capacidad: cap, cantidad_total: rTipo === 'espacio' ? 1 : tot,
          estado: rEstado, activo: rActivo,
        });
        setFeedback(`Recurso ${rNombre.trim()} creado.`);
      } else if (resModal.target) {
        await updateResource.mutateAsync({
          id: resModal.target.id,
          input: {
            nombre: rNombre.trim(), descripcion: rDesc.trim(), tipo: resModal.target.tipo,
            id_categoria: rCat, ubicacion: rUbicacion.trim(), capacidad: cap, estado: rEstado, activo: rActivo,
          },
        });
        setFeedback(`Recurso ${rNombre.trim()} actualizado.`);
      }
      setResModal(null);
    } catch (error) {
      setRError(apiError(error).message);
    }
  }

  async function submitImage(event: FormEvent<HTMLFormElement> | null, selectedFile?: File) {
    event?.preventDefault();
    const imageFile = selectedFile ?? imgFile;
    if (!imgTarget || !imageFile) {
      setImgError('Selecciona un archivo PNG, JPEG o WebP de hasta 5 MB.');
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.has(imageFile.type) || imageFile.size > MAX_IMAGE_BYTES) {
      setImgError('Solo se permiten imágenes PNG, JPEG o WebP de máximo 5 MB.');
      return;
    }
    setImgError(null);
    try {
      const saved = await uploadImage.mutateAsync({ id: imgTarget.id, file: imageFile });
      if (!saved.imagen_url) throw new Error("El servidor no devolvio la imagen guardada.");
      setImgTarget(null);
      setImgFile(null);
      setFeedback(`Imagen de ${imgTarget.nombre} actualizada.`);
    } catch (error) {
      setImgError(apiError(error).message);
    }
  }

  function openCategoryModal(mode: 'create' | 'edit', target?: Category) {
    setCatModal({ mode, target });
    setCNombre(target?.nombre ?? '');
    setCTipo(target?.tipo ?? 'espacio');
    setCActivo(target?.activo ?? true);
    setCError(null);
  }

  async function submitCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!catModal || !cNombre.trim()) {
      setCError('Indica el nombre de la categoría.');
      return;
    }
    setCError(null);
    try {
      if (catModal.mode === 'create') {
        await createCategory.mutateAsync({ nombre: cNombre.trim(), tipo: cTipo, activo: cActivo });
        setFeedback(`Categoría ${cNombre.trim()} creada.`);
      } else if (catModal.target) {
        await updateCategory.mutateAsync({ id: catModal.target.id, input: { nombre: cNombre.trim(), tipo: cTipo, activo: cActivo } });
        setFeedback(`Categoría ${cNombre.trim()} actualizada.`);
      }
      setCatModal(null);
    } catch (error) {
      setCError(apiError(error).message);
    }
  }

  async function confirmRetireResource() {
    if (!retireRes) return;
    setRetireError(null);
    try {
      await deactivateResource.mutateAsync(retireRes.id);
      setRetireRes(null);
      setFeedback(`Recurso ${retireRes.nombre} retirado del catálogo público.`);
    } catch (error) {
      setRetireError(apiError(error).message);
    }
  }

  async function confirmRetireCategory() {
    if (!retireCat) return;
    setRetireError(null);
    try {
      await deactivateCategory.mutateAsync(retireCat.id);
      setRetireCat(null);
      setFeedback(`Categoría ${retireCat.nombre} retirada.`);
    } catch (error) {
      setRetireError(apiError(error).message);
    }
  }

  const modalCategories = categories.filter((c) => c.tipo === rTipo);

  return <>
    <div className="page-heading">
      <div><p className="eyebrow">Administración</p><h1>Recursos y categorías</h1>
        <p className="page-description">Gestiona espacios, equipos, imágenes en Storage y categorías del catálogo institucional.</p></div>
      <div className="action-cluster">
        <button type="button" className="button button-secondary" onClick={() => openCategoryModal('create')}>
          <Tag size={17} aria-hidden="true" />Nueva categoría
        </button>
        <button type="button" className="button button-primary" onClick={() => openResourceModal('create')}>
          <Plus size={17} aria-hidden="true" />Nuevo recurso
        </button>
      </div>
    </div>

    <div className="tab-strip" role="tablist" aria-label="Secciones de catálogo">
      <button type="button" role="tab" aria-selected={tab === 'resources'}
        className={`tab-button${tab === 'resources' ? ' active' : ''}`} onClick={() => setTab('resources')}>
        Recursos ({resources.length})
      </button>
      <button type="button" role="tab" aria-selected={tab === 'categories'}
        className={`tab-button${tab === 'categories' ? ' active' : ''}`} onClick={() => setTab('categories')}>
        Categorías ({categories.length})
      </button>
    </div>

    {feedback && <div className="notice notice-success" role="status">
      <CheckCircle2 size={19} aria-hidden="true" /><div><strong>{feedback}</strong></div>
      <button type="button" className="text-button" onClick={() => setFeedback(null)}>Cerrar</button>
    </div>}

    {tab === 'resources' && <>
      <section className="catalog-filters" aria-label="Filtrar recursos administrativos">
        <div className="filter-grid">
          <div className="form-field">
            <label htmlFor="adm-res-q">Buscar</label>
            <input id="adm-res-q" type="search" value={qFilter} placeholder="Nombre o ubicación"
              onChange={(event) => setQFilter(event.target.value)} />
          </div>
          <div className="form-field">
            <label htmlFor="adm-res-type">Tipo</label>
            <select id="adm-res-type" value={tipoFilter} onChange={(event) => setTipoFilter(event.target.value as ResourceType | '')}>
              <option value="">Todos</option>
              <option value="espacio">Espacio</option>
              <option value="equipo">Equipo</option>
            </select>
          </div>
        </div>
      </section>

      {resourcesQuery.isLoading && <LoadingBlock label="Cargando recursos…" />}
      {resourcesQuery.isError && <ErrorState title="No pudimos cargar los recursos" message={apiError(resourcesQuery.error).message}
        onRetry={() => void resourcesQuery.refetch()} />}
      {resourcesQuery.data && resources.length === 0 && <EmptyState icon={Building2} title="Sin recursos con esos filtros">
        Cambia el filtro de tipo o búsqueda, o crea un nuevo recurso.
      </EmptyState>}
      {resourcesQuery.data && resources.length > 0 && <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Recurso</th>
              <th>Tipo / Categoría</th>
              <th>Capacidad / Total</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {resources.map((item) => <tr key={item.id}>
              <td><div style={{display:'flex',alignItems:'center',gap:12}}>
                {item.imagen_url ? <img src={item.imagen_url} alt={`Imagen de ${item.nombre}`} loading="lazy" style={{width:64,height:52,objectFit:'cover',borderRadius:8,flexShrink:0}} /> : <span style={{width:64,height:52,display:'grid',placeItems:'center',border:'1px solid rgb(var(--color-line))',borderRadius:8,fontSize:10,textAlign:'center',flexShrink:0}}>Sin imagen</span>}
                <div><strong>{item.nombre}</strong><span>{item.ubicacion}</span></div>
              </div></td>
              <td><strong>{item.tipo === 'espacio' ? 'Espacio' : 'Equipo'}</strong><span>{categoryMap.get(item.id_categoria) ?? item.id_categoria}</span></td>
              <td>{item.tipo === 'espacio' ? `${item.capacidad} personas` : `${item.cantidad_disponible} / ${item.cantidad_total}`}</td>
              <td><span className={`status-badge status-${item.activo && item.estado === 'disponible' ? 'aprobada' : item.estado}`}>
                {item.activo ? item.estado : 'retirado'}
              </span></td>
              <td>
                <div className="action-cluster">
                  <button type="button" className="button button-secondary" onClick={() => openResourceModal('edit', item)}>Editar</button>
                  <button type="button" className="button button-secondary" onClick={() => { setImgTarget(item); setImgFile(null); setImgError(null); }}>
                    <ImageUp size={15} aria-hidden="true" />{item.imagen_url ? 'Cambiar imagen' : 'Añadir imagen'}
                  </button>
                  {item.activo && <button type="button" className="button button-danger"
                    onClick={() => { setRetireRes(item); setRetireError(null); }}>Retirar</button>}
                </div>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>}
    </>}

    {tab === 'categories' && <>
      {categoriesQuery.isLoading && <LoadingBlock label="Cargando categorías…" />}
      {categoriesQuery.isError && <ErrorState title="No pudimos cargar las categorías" message={apiError(categoriesQuery.error).message}
        onRetry={() => void categoriesQuery.refetch()} />}
      {categoriesQuery.data && <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th>Nombre</th><th>Tipo</th><th>Estado</th><th>Acciones</th></tr></thead>
          <tbody>
            {categories.map((cat) => <tr key={cat.id}>
              <td><strong>{cat.nombre}</strong></td>
              <td>{cat.tipo === 'espacio' ? 'Espacio' : 'Equipo'}</td>
              <td><span className={`status-badge status-${cat.activo ? 'aprobada' : 'inactivo'}`}>{cat.activo ? 'Activa' : 'Retirada'}</span></td>
              <td>
                <div className="action-cluster">
                  <button type="button" className="button button-secondary" onClick={() => openCategoryModal('edit', cat)}>Editar</button>
                  {cat.activo && <button type="button" className="button button-danger"
                    onClick={() => { setRetireCat(cat); setRetireError(null); }}>Retirar</button>}
                </div>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>}
    </>}

    <FormDialog wide open={Boolean(resModal)} title={resModal?.mode === 'edit' ? 'Editar recurso' : 'Nuevo recurso'}
      submitLabel={resModal?.mode === 'edit' ? 'Guardar cambios' : 'Crear recurso'}
      busy={createResource.isPending || updateResource.isPending} error={rError}
      onSubmit={(event) => void submitResource(event)}
      onClose={() => { if (!createResource.isPending && !updateResource.isPending) setResModal(null); }}>
      <fieldset className="resource-form-section"><legend>Datos del recurso</legend><div className="resource-section-fields">
      <div className="form-field"><label htmlFor="ar-name">Nombre</label>
        <input id="ar-name" value={rNombre} onChange={(event) => setRNombre(event.target.value)} /></div>
      <div className="form-field"><label htmlFor="ar-desc">Descripción</label>
        <textarea id="ar-desc" rows={3} value={rDesc} onChange={(event) => setRDesc(event.target.value)} /></div>
      </div></fieldset>
      <fieldset className="resource-form-section"><legend>Clasificación y ubicación</legend><div className="resource-section-fields">
      <div className="loan-datetime-grid">
        <div className="form-field"><label htmlFor="ar-type">Tipo</label>
          <select id="ar-type" value={rTipo} disabled={resModal?.mode === 'edit'} onChange={(event) => {
            const next = event.target.value as ResourceType;
            setRTipo(next);
            const first = categories.find((c) => c.tipo === next && c.activo);
            setRCat(first?.id ?? '');
            if (next === 'espacio') setRTotal('1');
          }}>
            <option value="espacio">Espacio</option>
            <option value="equipo">Equipo</option>
          </select></div>
        <div className="form-field"><label htmlFor="ar-cat">Categoría</label>
          <select id="ar-cat" value={rCat} onChange={(event) => setRCat(event.target.value)}>
            <option value="">Selecciona categoría</option>
            {modalCategories.map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.activo ? '' : ' (retirada)'}</option>)}
          </select></div>
      </div>
      <div className="form-field"><label htmlFor="ar-loc">Ubicación</label>
        <input id="ar-loc" value={rUbicacion} onChange={(event) => setRUbicacion(event.target.value)} /></div>
      </div></fieldset>
      <fieldset className="resource-form-section"><legend>Disponibilidad y publicación</legend><div className="resource-section-fields">
      <div className="loan-datetime-grid">
        <div className="form-field"><label htmlFor="ar-cap">Capacidad (personas)</label>
          <input id="ar-cap" type="number" min={0} step={1} value={rCapacidad} onChange={(event) => setRCapacidad(event.target.value)} /></div>
        {resModal?.mode === 'create' && <div className="form-field"><label htmlFor="ar-tot">Cantidad total</label>
          <input id="ar-tot" type="number" min={1} step={1} disabled={rTipo === 'espacio'}
            value={rTipo === 'espacio' ? '1' : rTotal} onChange={(event) => setRTotal(event.target.value)} /></div>}
      </div>
      <div className="loan-datetime-grid">
        <div className="form-field"><label htmlFor="ar-state">Estado</label>
          <select id="ar-state" value={rEstado} onChange={(event) => setREstado(event.target.value as Resource['estado'])}>
            <option value="disponible">Disponible</option>
            <option value="mantenimiento">Mantenimiento</option>
            <option value="inactivo">Inactivo</option>
          </select></div>
        <div className="form-field"><label htmlFor="ar-active">Publicación</label>
          <select id="ar-active" value={rActivo ? 'true' : 'false'} onChange={(event) => setRActivo(event.target.value === 'true')}>
            <option value="true">Activo en catálogo</option>
            <option value="false">Retirado</option>
          </select></div>
      </div>
      </div></fieldset>
    </FormDialog>

    <FormDialog open={Boolean(imgTarget)} title={imgTarget ? `Imagen de ${imgTarget.nombre}` : 'Subir imagen'}
      submitLabel="Subir imagen" busy={uploadImage.isPending} error={imgError}
      onSubmit={(event) => void submitImage(event)} onClose={() => { if (!uploadImage.isPending) setImgTarget(null); }}>
      <p className="field-hint">Formatos permitidos: PNG, JPEG o WebP de hasta 5 MB.</p>
      <p className="field-hint">Selecciona una foto: se guardará automáticamente en {imgTarget?.nombre}. Espera la confirmación antes de cerrar.</p>
      {uploadImage.isPending && <p className="notice notice-info" role="status">Subiendo y guardando la imagen…</p>}
      {!imgFile && imgTarget?.imagen_url && <img src={imgTarget.imagen_url} alt="Imagen guardada actualmente" style={{maxWidth:'100%',maxHeight:200,objectFit:'contain'}} />}
      {imgPreview && <img src={imgPreview} alt="Vista previa de la imagen elegida" style={{maxWidth:'100%',maxHeight:240,objectFit:'contain'}} />}
      <div className="form-field">
        <label htmlFor="ar-image">Archivo de imagen</label>
        <input id="ar-image" type="file" accept="image/png,image/jpeg,image/webp"
          disabled={uploadImage.isPending} onChange={(event) => { const file = event.target.files?.[0]; setImgFile(file ?? null); if (file) void submitImage(null, file); }} />
      </div>
    </FormDialog>

    <FormDialog open={Boolean(catModal)} title={catModal?.mode === 'edit' ? 'Editar categoría' : 'Nueva categoría'}
      submitLabel="Guardar" busy={createCategory.isPending || updateCategory.isPending} error={cError}
      onSubmit={(event) => void submitCategory(event)}
      onClose={() => { if (!createCategory.isPending && !updateCategory.isPending) setCatModal(null); }}>
      <div className="form-field"><label htmlFor="ac-name">Nombre</label>
        <input id="ac-name" value={cNombre} onChange={(event) => setCNombre(event.target.value)} /></div>
      <div className="loan-datetime-grid">
        <div className="form-field"><label htmlFor="ac-type">Tipo</label>
          <select id="ac-type" value={cTipo} onChange={(event) => setCTipo(event.target.value as ResourceType)}>
            <option value="espacio">Espacio</option>
            <option value="equipo">Equipo</option>
          </select></div>
        <div className="form-field"><label htmlFor="ac-active">Estado</label>
          <select id="ac-active" value={cActivo ? 'true' : 'false'} onChange={(event) => setCActivo(event.target.value === 'true')}>
            <option value="true">Activa</option>
            <option value="false">Retirada</option>
          </select></div>
      </div>
    </FormDialog>

    <ConfirmDialog open={Boolean(retireRes)} title="Retirar recurso" confirmLabel="Sí, retirar"
      busy={deactivateResource.isPending} error={retireError} onConfirm={() => void confirmRetireResource()}
      onClose={() => { if (!deactivateResource.isPending) setRetireRes(null); }}>
      {retireRes && <p>Se retirará <strong>{retireRes.nombre}</strong> del catálogo público conservando su historial.</p>}
    </ConfirmDialog>

    <ConfirmDialog open={Boolean(retireCat)} title="Retirar categoría" confirmLabel="Sí, retirar"
      busy={deactivateCategory.isPending} error={retireError} onConfirm={() => void confirmRetireCategory()}
      onClose={() => { if (!deactivateCategory.isPending) setRetireCat(null); }}>
      {retireCat && <p>Se retirará la categoría <strong>{retireCat.nombre}</strong> (solo si no tiene recursos activos).</p>}
    </ConfirmDialog>
  </>;
}

