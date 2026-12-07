import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Resource } from '../types/index.js';

export interface CartEquipmentItem {
  id_recurso: string;
  nombre: string;
  ubicacion: string;
  cantidad: number;
  cantidad_total: number;
}

interface LoanCartValue {
  items: CartEquipmentItem[];
  addItem: (resource: Resource, cantidad?: number) => void;
  setQuantity: (id: string, cantidad: number) => void;
  removeItem: (id: string) => void;
  clear: () => void;
}

const LoanCartContext = createContext<LoanCartValue | null>(null);

export function LoanCartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartEquipmentItem[]>([]);

  function addItem(resource: Resource, cantidad = 1) {
    if (resource.tipo !== 'equipo' || resource.estado !== 'disponible') return;
    setItems((current) => {
      const existing = current.find((item) => item.id_recurso === resource.id);
      if (existing) {
        return current.map((item) => item.id_recurso === resource.id
          ? { ...item, cantidad: Math.min(resource.cantidad_total, item.cantidad + cantidad) }
          : item);
      }
      if (current.length >= 50) return current;
      return [...current, {
        id_recurso: resource.id,
        nombre: resource.nombre,
        ubicacion: resource.ubicacion,
        cantidad: Math.max(1, Math.min(resource.cantidad_total, cantidad)),
        cantidad_total: resource.cantidad_total,
      }];
    });
  }

  function setQuantity(id: string, cantidad: number) {
    setItems((current) => current.map((item) => item.id_recurso === id
      ? { ...item, cantidad: Math.max(1, Math.min(item.cantidad_total, Math.trunc(cantidad) || 1)) }
      : item));
  }

  function removeItem(id: string) {
    setItems((current) => current.filter((item) => item.id_recurso !== id));
  }

  function clear() {
    setItems([]);
  }

  return <LoanCartContext.Provider value={{ items, addItem, setQuantity, removeItem, clear }}>
    {children}
  </LoanCartContext.Provider>;
}

export function useLoanCart() {
  const context = useContext(LoanCartContext);
  if (!context) throw new Error('useLoanCart requiere LoanCartProvider.');
  return context;
}

