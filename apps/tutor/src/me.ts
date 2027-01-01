import { createContext, useContext } from 'react';
export type Pet = { id: string; clinic_id: string; name: string; species: string; breed: string | null; sex: string | null; neutered: boolean | null; birth_date: string | null; color: string | null; microchip: string | null; allergies: string | null; photo_file_id: string | null; deceased_at: string | null; weight_kg: number | null; stay_id: string | null; owner: boolean };
export type Clinic = { id: string; slug: string; name: string; phone: string | null; whatsapp: string | null; address: string | null; brand_color: string; has_logo: boolean; timezone: string; owner: boolean };
export type Me = { user: { id: string; name: string; email: string; phone: string | null }; clinics: Clinic[]; pets: Pet[]; unread: number };
export const MeCtx = createContext<Me>(null!);
export const useMe = () => useContext(MeCtx);
export const photo = (p?: { id: string; photo_file_id?: string | null }) => (p?.photo_file_id ? `/tutor/pets/${p.id}/arquivos/${p.photo_file_id}` : null);
export const usePet = (id?: string) => useMe().pets.find((p) => p.id === id);
