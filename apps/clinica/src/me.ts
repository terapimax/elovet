import { createContext, useContext } from 'react';
export type Me = {
  user: { id: string; name: string; email: string }; role: string; is_vet: boolean; can: { admin: boolean; vet: boolean; clinical: boolean; finance: boolean };
  clinic: { id: string; slug: string; name: string; legal_name: string | null; cnpj: string | null; crmv: string | null; phone: string | null; whatsapp: string | null; email: string | null; address: string | null; brand_color: string; logo_file_id: string | null; timezone: string; hours: Record<string, [string, string][]>; offer_minutes: number; plan: string };
  clinics: { id: string; name: string }[]; app_url: string;
};
export const MeCtx = createContext<Me>(null!);
export const useMe = () => useContext(MeCtx);
export const photo = (id?: string | null) => (id ? `/clinica/arquivos/${id}` : null);
