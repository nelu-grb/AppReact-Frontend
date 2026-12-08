import { useState, useEffect, useCallback, useMemo, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import apiClient from '../services/apiClient';
import { API_ENDPOINTS } from '../config/apiConfig';

export type PropertyType = 'Hostal' | 'Cabaña' | 'Lodge' | 'Apartamento';

export interface Property {
  id: string;
  code: string;
  name: string;
  location: string;
  region: string;
  type: PropertyType;
  totalRooms: number;
  occupiedRooms: number;
  cleaningRooms: number;
  description?: string;
  address?: string;
  maxOccupancy?: number;
  bathrooms?: number;
  pricePerNight?: number;
  available?: boolean;
}

const UI_TO_API_TYPE: Record<PropertyType, string> = {
  Hostal: 'HABITACION',
  Cabaña: 'CABANA',
  Lodge: 'SUITE',
  Apartamento: 'APARTAMENTO',
};

const API_TO_UI_TYPE: Record<string, PropertyType> = {
  HABITACION: 'Hostal',
  CABANA: 'Cabaña',
  SUITE: 'Lodge',
  APARTAMENTO: 'Apartamento',
};

const REGIONS_LIST = ['Todas', 'Región RM', 'Región V', 'Región IX', 'Región X', 'Región II'];
const TYPES_LIST = ['Todos', 'Hostal', 'Cabaña', 'Lodge', 'Apartamento'] as const;
const SORT_OPTIONS = [
  { id: 'nombre', label: 'Nombre (A–Z)' },
  { id: 'ocupacion', label: 'Mayor ocupación' },
  { id: 'disponibles', label: 'Más disponibles' },
  { id: 'codigo', label: 'Código' },
] as const;
type SortOrder = (typeof SORT_OPTIONS)[number]['id'];
type ViewMode = 'tarjetas' | 'lista';

const emptyForm = {
  name: '',
  description: '',
  address: '',
  location: '',
  region: 'Región RM',
  type: 'Hostal' as PropertyType,
  totalRooms: 1,
  bathrooms: 1,
  pricePerNight: 0,
  maxOccupancy: 1,
  available: true,
};

type CatalogFormData = typeof emptyForm;

const normalizeStatus = (status?: string) =>
  status ? status.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase() : '';

const slugify = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const occupancyPct = (p: Pick<Property, 'totalRooms' | 'occupiedRooms'>) => {
  if (p.totalRooms <= 0) return 0;
  return Math.round((Math.min(p.occupiedRooms, p.totalRooms) / p.totalRooms) * 100);
};

const availableUnits = (p: Pick<Property, 'totalRooms' | 'occupiedRooms' | 'cleaningRooms'>) =>
  Math.max(0, p.totalRooms - p.occupiedRooms - p.cleaningRooms);

const statusOf = (p: Pick<Property, 'totalRooms' | 'occupiedRooms'>) => {
  if (p.occupiedRooms <= 0) return 'disponible';
  if (p.occupiedRooms >= p.totalRooms) return 'completo';
  return 'parcial';
};

const codeNumber = (code: string) => {
  const n = Number.parseInt(code.replace(/\D/g, ''), 10);
  return Number.isNaN(n) ? 0 : n;
};

const mapUnitToProperty = (unit: any, rawReservations: any[]): Property => {
  const currentUnitId = String(unit.unitId || unit.id);

  const activeOccupants = rawReservations.filter((res: any) => {
    const resUnitId = String(res.unitId || res.alojamientoId || (res.unit && res.unit.id) || '');
    const estado = normalizeStatus(res.status ?? res.estado);
    return resUnitId === currentUnitId && estado === 'EN_ESTADIA';
  });

  return {
    id: currentUnitId,
    code: `U${currentUnitId}`,
    name: unit.name || 'Sin nombre',
    location: unit.city || 'Sin ciudad',
    region: 'Región RM',
    type: API_TO_UI_TYPE[unit.type] ?? 'Cabaña',
    totalRooms: Number(unit.rooms) || 1,
    occupiedRooms: activeOccupants.length,
    cleaningRooms: 0,
    description: unit.description || '',
    address: unit.address || '',
    maxOccupancy: Number(unit.maxOccupancy) || 0,
    bathrooms: Number(unit.bathrooms) || 0,
    pricePerNight: Number(unit.pricePerNight) || 0,
    available: unit.availability !== false,
  };
};

function Icon({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  );
}

function TypeIcon({ type }: { type: PropertyType }) {
  const common = 'h-5 w-5';
  let icon = (
    <Icon className={common}><path d="M3 21h18M5 21V7l8-4 6 3v15M9 10h.01M9 14h.01M9 18h.01M13 14h2v7h-2z" /></Icon>
  );
  if (type === 'Cabaña') icon = <Icon className={common}><path d="M12 3v18M5 21l7-9 7 9M8 21v-3m8 3v-3M4 10l8-7 8 7" /></Icon>;
  if (type === 'Lodge') icon = <Icon className={common}><path d="M8 3l4 8 5-5 4 15H3L8 3zM4 21h16" /></Icon>;
  if (type === 'Apartamento') icon = <Icon className={common}><path d="M3 21h18M6 21V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v16M9 8h.01M12 8h.01M15 8h.01M9 12h.01M12 12h.01M15 12h.01M10 21v-4h4v4" /></Icon>;
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
      {icon}
    </span>
  );
}

function StatusPill({ property }: { property: Property }) {
  const status = statusOf(property);
  const map = {
    disponible: { label: 'Disponible', cls: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
    parcial: { label: 'Parcial', cls: 'bg-blue-50 text-blue-700', dot: 'bg-blue-500' },
    completo: { label: 'Completo', cls: 'bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
  } as const;
  const s = map[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden="true" />
      {s.label}
    </span>
  );
}

function OccupancyBar({ property, className = '' }: { property: Property; className?: string }) {
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-slate-200 ${className}`} aria-hidden="true">
      <div className="h-full rounded-full bg-blue-600" style={{ width: `${occupancyPct(property)}%` }} />
    </div>
  );
}

function UnitMap({ property }: { property: Property }) {
  const label = `${property.occupiedRooms} de ${property.totalRooms} unidades ocupadas`;
  if (property.totalRooms > 18) {
    return (
      <div role="img" aria-label={label} className="w-32">
        <OccupancyBar property={property} className="h-2" />
      </div>
    );
  }
  return (
    <div role="img" aria-label={label} className="flex max-w-36 flex-wrap justify-end gap-1.5">
      {Array.from({ length: property.totalRooms }, (_, i) => (
        <span
          key={i}
          className={`h-5 w-5 rounded-[6px] ${i < property.occupiedRooms ? 'bg-blue-600' : 'border border-emerald-400/40 bg-emerald-50'}`}
        />
      ))}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: number | string; hint: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs tracking-wider text-slate-300 uppercase">{label}</p>
      <p className="mt-1 text-4xl font-semibold tabular-nums text-white">{value}</p>
      <p className="mt-0.5 truncate text-sm text-slate-300">{hint}</p>
    </div>
  );
}

function NetworkSummary({ properties }: { properties: Property[] }) {
  const units = properties.reduce((sum, p) => sum + p.totalRooms, 0);
  const occupied = properties.reduce((sum, p) => sum + Math.min(p.occupiedRooms, p.totalRooms), 0);
  const available = Math.max(0, units - occupied);
  const pct = units > 0 ? Math.round((occupied / units) * 100) : 0;
  return (
    <section aria-label="Consolidado de la red" className="relative isolate overflow-hidden rounded-3xl bg-slate-900 px-6 py-7 text-white sm:px-9 animate-scale-in stagger-1">
      <svg viewBox="0 0 1200 220" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-full w-full text-white">
        <path d="M0 220V150l90-48 70 34 110-88 95 70 60-34 120 76 90-112 105 96 80-44 110 66 95-58 175 82v60Z" fill="currentColor" opacity="0.05" />
        <path d="M0 220v-36l140-52 120 44 150-74 130 62 110-40 150 58 130-66 270 78v26Z" fill="currentColor" opacity="0.05" />
      </svg>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)] lg:items-end">
        <div>
          <p className="text-xs tracking-wider text-slate-300 uppercase">Ocupación de la red</p>
          <p className="mt-1 text-6xl leading-none font-semibold tabular-nums text-white">
            {pct}<span className="text-3xl text-slate-300">%</span>
          </p>
          <div className="mt-4 h-2 max-w-xs overflow-hidden rounded-full bg-white/15" aria-hidden="true">
            <div className="h-full rounded-full bg-sky-300" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-sm text-slate-300">{occupied} de {units} unidades ocupadas hoy</p>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4 lg:border-l lg:border-white/15 lg:pl-9">
          <Stat label="Propiedades" value={properties.length} hint="en la red" />
          <Stat label="Unidades" value={units} hint="habitaciones" />
          <Stat label="Ocupadas" value={occupied} hint="ahora mismo" />
          <Stat label="Disponibles" value={available} hint="para reservar" />
        </div>
      </div>
    </section>
  );
}

export default function Catalog() {
  const { isAdmin, isRecepcionista, isHuesped } = useAuth();
  const isStaff = isAdmin || isRecepcionista;

  const [properties, setProperties] = useState<Property[]>([]);
  const [selectedType, setSelectedType] = useState<string>('Todos');
  const [selectedRegion, setSelectedRegion] = useState<string>('Todas');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('nombre');
  const [viewMode, setViewMode] = useState<ViewMode>('tarjetas');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPropertyId, setEditingPropertyId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState<CatalogFormData>(emptyForm);

  const fetchCatalogAndOccupancy = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [catalogResponse, reservationsResponse] = await Promise.all([
        apiClient.get(API_ENDPOINTS.catalog.list),
        isStaff ? apiClient.get(API_ENDPOINTS.reservations.list) : Promise.resolve({ data: [] }),
      ]);

      const rawUnits = Array.isArray(catalogResponse.data)
        ? catalogResponse.data
        : (catalogResponse.data?.content || []);
      const rawReservations = isStaff
        ? Array.isArray(reservationsResponse.data)
          ? reservationsResponse.data
          : (reservationsResponse.data?.content || [])
        : [];

      setProperties(rawUnits.map((unit: any) => mapUnitToProperty(unit, rawReservations)));
    } catch (error) {
      console.error('Error al cargar el catálogo y cruzar ocupación:', error);
      setLoadError('No se pudo cargar el catálogo. Verifica la conexión con el servicio.');
    } finally {
      setIsLoading(false);
    }
  }, [isStaff]);

  useEffect(() => {
    fetchCatalogAndOccupancy();
  }, [fetchCatalogAndOccupancy]);

  const filteredProperties = useMemo(() => {
    const q = slugify(searchTerm);
    const filtered = properties.filter((prop) => {
      const matchesType = selectedType === 'Todos' || prop.type === selectedType;
      const matchesRegion = selectedRegion === 'Todas' || prop.region === selectedRegion;
      const matchesSearch = !q || [prop.name, prop.location, prop.region, prop.code].some((f) => slugify(f || '').includes(q));
      return matchesType && matchesRegion && matchesSearch;
    });
    const sorted = [...filtered];
    switch (sortOrder) {
      case 'ocupacion':
        return sorted.sort((a, b) => occupancyPct(b) - occupancyPct(a) || a.name.localeCompare(b.name, 'es'));
      case 'disponibles':
        return sorted.sort((a, b) => availableUnits(b) - availableUnits(a) || a.name.localeCompare(b.name, 'es'));
      case 'codigo':
        return sorted.sort((a, b) => codeNumber(a.code) - codeNumber(b.code));
      default:
        return sorted.sort((a, b) => a.name.localeCompare(b.name, 'es'));
    }
  }, [properties, selectedType, selectedRegion, searchTerm, sortOrder]);

  const hasFilters = selectedType !== 'Todos' || selectedRegion !== 'Todas' || searchTerm.trim() !== '';
  const visibleUnits = filteredProperties.reduce((sum, p) => sum + p.totalRooms, 0);

  const typeTabs = useMemo(() => {
    const withoutType = properties.filter((p) => {
      const matchesRegion = selectedRegion === 'Todas' || p.region === selectedRegion;
      const q = slugify(searchTerm);
      const matchesSearch = !q || [p.name, p.location, p.region, p.code].some((f) => slugify(f || '').includes(q));
      return matchesRegion && matchesSearch;
    });
    return (TYPES_LIST as readonly string[]).map((t) => ({
      label: t,
      count: t === 'Todos' ? withoutType.length : withoutType.filter((p) => p.type === t).length,
    }));
  }, [properties, selectedRegion, searchTerm]);

  const clearFilters = () => {
    setSelectedType('Todos');
    setSelectedRegion('Todas');
    setSearchTerm('');
  };

  const handleOpenModal = (propertyToEdit?: Property) => {
    if (propertyToEdit) {
      setEditingPropertyId(propertyToEdit.id);
      setFormData({
        name: propertyToEdit.name,
        description: propertyToEdit.description || '',
        address: propertyToEdit.address || '',
        location: propertyToEdit.location,
        region: propertyToEdit.region || 'Región RM',
        type: propertyToEdit.type,
        totalRooms: propertyToEdit.totalRooms,
        bathrooms: propertyToEdit.bathrooms || 1,
        pricePerNight: propertyToEdit.pricePerNight || 0,
        maxOccupancy: propertyToEdit.maxOccupancy || 1,
        available: propertyToEdit.available !== false,
      });
    } else {
      setEditingPropertyId(null);
      setFormData(emptyForm);
    }
    setIsModalOpen(true);
  };

  const handleSaveProperty = async (e: FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.location.trim() || formData.totalRooms <= 0) {
      alert('Por favor ingresa datos válidos para la propiedad.');
      return;
    }

    const payload = {
      name: formData.name.trim(),
      description: formData.description.trim(),
      address: formData.address.trim(),
      type: UI_TO_API_TYPE[formData.type],
      city: formData.location.trim(),
      availability: formData.available,
      rooms: Number(formData.totalRooms),
      bathrooms: Number(formData.bathrooms),
      pricePerNight: Number(formData.pricePerNight),
      maxOccupancy: Number(formData.maxOccupancy),
    };

    try {
      setIsSaving(true);
      if (editingPropertyId) {
        await apiClient.put(API_ENDPOINTS.catalog.update(editingPropertyId), payload);
      } else {
        await apiClient.post(API_ENDPOINTS.catalog.create, payload);
      }
      setIsModalOpen(false);
      await fetchCatalogAndOccupancy();
    } catch (error: any) {
      console.error('Error al guardar la unidad:', error);
      const message = error?.response?.data?.message || error?.message || 'No se pudo guardar la unidad.';
      alert(`Error al guardar: ${message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteProperty = async (id: string) => {
    if (!confirm('¿Estás seguro de eliminar esta propiedad del catálogo?')) return;
    try {
      await apiClient.delete(API_ENDPOINTS.catalog.delete(id));
      await fetchCatalogAndOccupancy();
    } catch (error: any) {
      console.error('Error al eliminar la unidad:', error);
      const message = error?.response?.data?.message || error?.message || 'No se pudo eliminar la unidad.';
      alert(`Error al eliminar: ${message}`);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900">
      <main className="mx-auto max-w-[1440px] px-4 pt-8 pb-16 sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between animate-fade-up">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-medium tracking-wider text-blue-600 uppercase">
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              En tiempo real
            </p>
            <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">
              {isHuesped ? 'Explora nuestras unidades' : 'Catálogo de unidades y propiedades'}
            </h1>
            <p className="mt-1.5 text-slate-500">
              {isHuesped ? 'Encuentra el alojamiento ideal y reserva directamente.' : 'Disponibilidad y estado de cada propiedad de la red, de un vistazo.'}
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => handleOpenModal()}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <Icon className="h-4 w-4"><path d="M12 5v14M5 12h14" /></Icon>
              Agregar propiedad
            </button>
          )}
        </div>

        {isStaff && <div className="mt-7"><NetworkSummary properties={properties} /></div>}

        <section aria-label="Propiedades" className="mt-8">
          <div className="flex flex-col gap-4">
            <div role="group" aria-label="Tipo de unidad" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
              {typeTabs.map((tab) => {
                const active = selectedType === tab.label;
                return (
                  <button
                    key={tab.label}
                    type="button"
                    onClick={() => setSelectedType(tab.label)}
                    className={`flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors ${
                      active ? 'border-blue-600 bg-blue-600 text-white' : 'bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50'
                    }`}
                  >
                    {tab.label}
                    <span className={`rounded-full px-1.5 text-xs tabular-nums ${active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-52 flex-1 sm:max-w-md">
                <Icon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></Icon>
                <input
                  type="search"
                  aria-label="Buscar propiedades"
                  placeholder={isHuesped ? 'Buscar por nombre o ciudad' : 'Buscar por nombre, ciudad o código'}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              {isStaff && (
                <select
                  value={selectedRegion}
                  onChange={(e) => setSelectedRegion(e.target.value)}
                  aria-label="Región"
                  className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  {REGIONS_LIST.map((r) => <option key={r} value={r}>{r === 'Todas' ? 'Todas las regiones' : r}</option>)}
                </select>
              )}

              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                aria-label="Ordenar por"
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                {SORT_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>

              <div role="group" aria-label="Vista" className="flex h-10 items-center rounded-lg border border-slate-200 bg-white p-1 sm:ml-auto">
                {(['tarjetas', 'lista'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-label={mode === 'tarjetas' ? 'Ver como tarjetas' : 'Ver como lista'}
                    onClick={() => setViewMode(mode)}
                    className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${viewMode === mode ? 'bg-blue-50 text-blue-600' : 'text-slate-400 hover:text-slate-700'}`}
                  >
                    {mode === 'tarjetas'
                      ? <Icon className="h-4 w-4"><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="8" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /><rect x="13" y="13" width="8" height="8" rx="1.5" /></Icon>
                      : <Icon className="h-4 w-4"><path d="M4 6h16M4 12h16M4 18h16" /></Icon>}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-5 flex min-h-8 items-center justify-between gap-3">
            <p className="text-sm text-slate-500">
              <span className="font-medium text-slate-900">{filteredProperties.length} {filteredProperties.length === 1 ? 'propiedad' : 'propiedades'}</span>
              {' · '}{visibleUnits} {visibleUnits === 1 ? 'unidad' : 'unidades'}
            </p>
            {hasFilters && (
              <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
                <Icon className="h-4 w-4"><path d="M18 6L6 18M6 6l12 12" /></Icon>
                Limpiar filtros
              </button>
            )}
          </div>

          {loadError && (
            <div className="mt-4 flex items-center justify-between gap-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-red-700">
              <p className="text-xs font-semibold">{loadError}</p>
              <button type="button" onClick={() => void fetchCatalogAndOccupancy()} className="text-xs font-bold underline underline-offset-2 hover:text-red-900">Reintentar</button>
            </div>
          )}

          {isLoading && <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Cargando catálogo...</div>}

          {!isLoading && filteredProperties.length === 0 && (
            <div className="mt-3 flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <Icon className="h-5 w-5"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5M8 11h6" /></Icon>
              </span>
              <h2 className="mt-4 text-xl font-semibold">Sin resultados</h2>
              <p className="mt-1 max-w-sm text-sm text-slate-500">Ninguna propiedad coincide con estos filtros.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {hasFilters && <button type="button" onClick={clearFilters} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium hover:bg-slate-50">Limpiar filtros</button>}
                {isAdmin && <button type="button" onClick={() => handleOpenModal()} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">Agregar propiedad</button>}
              </div>
            </div>
          )}

          {!isLoading && filteredProperties.length > 0 && viewMode === 'tarjetas' && (
            <div className="mt-3 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {filteredProperties.map((p) => {
                const available = availableUnits(p);
                return (
                  <article key={p.id} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
                    <header className="flex items-start gap-3">
                      <TypeIcon type={p.type} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
                            <span className="font-mono font-medium text-slate-900">{p.code}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{p.type}</span>
                          </p>
                          {isStaff && <StatusPill property={p} />}
                        </div>
                        <h3 className="mt-1 line-clamp-2 text-lg font-semibold leading-snug">{p.name}</h3>
                      </div>
                    </header>

                    <p className="mt-3 flex items-center gap-1.5 text-sm text-slate-500">
                      <Icon className="h-4 w-4 shrink-0"><path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" /></Icon>
                      <span className="truncate">{isHuesped ? p.location : `${p.location} · ${p.region}`}</span>
                    </p>

                    {isHuesped && p.description && <p className="mt-2 line-clamp-2 text-xs text-slate-500">{p.description}</p>}

                    {isStaff ? (
                      <div className="mt-4 rounded-xl bg-slate-50 p-4">
                        <div className="flex items-end justify-between gap-4">
                          <div>
                            <p className="text-[11px] tracking-wider text-slate-400 uppercase">Ocupación</p>
                            <p className="text-4xl leading-none font-semibold tabular-nums">
                              {occupancyPct(p)}<span className="text-xl text-slate-400">%</span>
                            </p>
                          </div>
                          <UnitMap property={p} />
                        </div>
                        <p className="mt-3 text-sm text-slate-500">{p.occupiedRooms} de {p.totalRooms} {p.totalRooms === 1 ? 'unidad ocupada' : 'unidades ocupadas'}</p>
                      </div>
                    ) : (
                      <div className="mt-4 flex items-end justify-between gap-3 rounded-xl bg-slate-50 p-4">
                        <div className="text-[11px] leading-relaxed text-slate-500">
                          {p.maxOccupancy ? <span>Hasta {p.maxOccupancy} personas</span> : null}
                          {p.maxOccupancy && p.bathrooms ? <span className="mx-1 text-slate-300">·</span> : null}
                          {p.bathrooms ? <span>{p.bathrooms} {p.bathrooms === 1 ? 'baño' : 'baños'}</span> : null}
                        </div>
                        {p.pricePerNight ? (
                          <div className="shrink-0 text-right">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Por noche</div>
                            <div className="text-sm font-bold text-blue-600">${Number(p.pricePerNight).toLocaleString('es-CL')}</div>
                          </div>
                        ) : null}
                      </div>
                    )}

                    <footer className="mt-4 flex items-center justify-between gap-3">
                      {isStaff ? (
                        <p className="min-w-0 truncate text-sm text-slate-500">
                          <span className={available > 0 ? 'font-semibold text-emerald-600' : 'font-semibold text-amber-600'}>{available}</span>{' '}
                          {available === 1 ? 'disponible' : 'disponibles'}
                        </p>
                      ) : <span />}

                      <div className="flex shrink-0 items-center gap-1">
                        {isHuesped && (p.available === false ? (
                          <span className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-500">No disponible</span>
                        ) : (
                          <Link to={`/reservations?unitId=${p.id}`} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">Reservar unidad</Link>
                        ))}
                        {isAdmin && (
                          <>
                            <button type="button" onClick={() => handleOpenModal(p)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50">
                              <Icon className="h-3.5 w-3.5"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></Icon>
                              Editar
                            </button>
                            <button type="button" onClick={() => void handleDeleteProperty(p.id)} aria-label={`Eliminar ${p.name}`} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600">
                              <Icon className="h-4 w-4"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></Icon>
                            </button>
                          </>
                        )}
                      </div>
                    </footer>
                  </article>
                );
              })}
            </div>
          )}

          {!isLoading && filteredProperties.length > 0 && viewMode === 'lista' && (
            <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Propiedad</th>
                    <th className="px-4 py-3 font-medium">Ubicación</th>
                    {isStaff && <th className="px-4 py-3 font-medium">Estado</th>}
                    {isStaff && <th className="px-4 py-3 font-medium">Ocupación</th>}
                    {isStaff && <th className="px-4 py-3 text-right font-medium">Disponibles</th>}
                    {isAdmin && <th className="px-5 py-3 text-right font-medium"><span className="sr-only">Acciones</span></th>}
                    {isHuesped && <th className="px-5 py-3 text-right font-medium">Acción</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProperties.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className="scale-90"><TypeIcon type={p.type} /></div>
                          <div className="min-w-0">
                            <p className="font-medium whitespace-nowrap">{p.name}</p>
                            <p className="text-xs text-slate-500"><span className="font-mono">{p.code}</span> · {p.type}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-500">{isHuesped ? p.location : `${p.location} · ${p.region}`}</td>
                      {isStaff && <td className="px-4 py-3"><StatusPill property={p} /></td>}
                      {isStaff && (
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <OccupancyBar property={p} className="w-24" />
                            <span className="w-10 font-medium tabular-nums">{occupancyPct(p)}%</span>
                          </div>
                        </td>
                      )}
                      {isStaff && <td className="px-4 py-3 text-right tabular-nums">{availableUnits(p)} <span className="text-slate-400">/ {p.totalRooms}</span></td>}
                      {isAdmin && (
                        <td className="px-5 py-3">
                          <div className="flex justify-end gap-1">
                            <button type="button" onClick={() => handleOpenModal(p)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={`Editar ${p.name}`}><Icon className="h-4 w-4"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></Icon></button>
                            <button type="button" onClick={() => void handleDeleteProperty(p.id)} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Eliminar ${p.name}`}><Icon className="h-4 w-4"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></Icon></button>
                          </div>
                        </td>
                      )}
                      {isHuesped && (
                        <td className="px-5 py-3 text-right">
                          {p.available === false ? <span className="text-xs text-slate-400">No disponible</span> : <Link to={`/reservations?unitId=${p.id}`} className="text-xs font-semibold text-blue-600 hover:text-blue-700">Reservar</Link>}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {isModalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-sm animate-fade-in">
          <div className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">{editingPropertyId ? 'Editar propiedad' : 'Agregar propiedad'}</h2>
                <p className="mt-1 text-sm text-slate-500">{editingPropertyId ? `Código ${properties.find(p => p.id === editingPropertyId)?.code ?? ''}` : 'El código se asigna automáticamente.'}</p>
              </div>
              <button type="button" onClick={() => setIsModalOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Cerrar">
                <Icon className="h-5 w-5"><path d="M18 6L6 18M6 6l12 12" /></Icon>
              </button>
            </div>

            <form onSubmit={handleSaveProperty} className="space-y-4">
              <Field label="Nombre">
                <input required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="input" placeholder="Ej. Cabaña Bosque Nativo" />
              </Field>
              <Field label="Descripción">
                <textarea rows={2} value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} className="input" placeholder="Descripción de la unidad" />
              </Field>
              <Field label="Dirección">
                <input value={formData.address} onChange={(e) => setFormData({ ...formData, address: e.target.value })} className="input" placeholder="Ej. Av. Providencia 1234" />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Tipo">
                  <select value={formData.type} onChange={(e) => setFormData({ ...formData, type: e.target.value as PropertyType })} className="input">
                    <option value="Hostal">Hostal</option><option value="Cabaña">Cabaña</option><option value="Lodge">Lodge</option><option value="Apartamento">Apartamento</option>
                  </select>
                </Field>
                <Field label="Habitaciones">
                  <input type="number" min="1" required value={formData.totalRooms} onChange={(e) => setFormData({ ...formData, totalRooms: parseInt(e.target.value, 10) || 0 })} className="input" />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Baños">
                  <input type="number" min="0" required value={formData.bathrooms} onChange={(e) => setFormData({ ...formData, bathrooms: parseInt(e.target.value, 10) || 0 })} className="input" />
                </Field>
                <Field label="Capacidad máx.">
                  <input type="number" min="1" required value={formData.maxOccupancy} onChange={(e) => setFormData({ ...formData, maxOccupancy: parseInt(e.target.value, 10) || 0 })} className="input" />
                </Field>
              </div>
              <Field label="Precio por noche (CLP)">
                <input type="number" min="0" required value={formData.pricePerNight} onChange={(e) => setFormData({ ...formData, pricePerNight: parseFloat(e.target.value) || 0 })} className="input" />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Ciudad">
                  <input required value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })} className="input" placeholder="Ej. Pucón" />
                </Field>
                <Field label="Región (solo UI)">
                  <select value={formData.region} onChange={(e) => setFormData({ ...formData, region: e.target.value })} className="input">
                    {REGIONS_LIST.filter(r => r !== 'Todas').map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={formData.available} onChange={(e) => setFormData({ ...formData, available: e.target.checked })} className="rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
                Unidad disponible
              </label>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                <button type="button" onClick={() => setIsModalOpen(false)} disabled={isSaving} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancelar</button>
                <button type="submit" disabled={isSaving} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                  {isSaving ? 'Guardando...' : editingPropertyId ? 'Guardar cambios' : 'Agregar propiedad'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style>{`.input{width:100%;border:1px solid rgb(226 232 240);border-radius:0.75rem;padding:0.5rem 0.75rem;font-size:0.875rem;outline:none}.input:focus{border-color:rgb(59 130 246);box-shadow:0 0 0 2px rgb(219 234 254)}}`}</style>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label className="text-xs font-semibold text-slate-700">{label}</label>
      {children}
    </div>
  );
}
