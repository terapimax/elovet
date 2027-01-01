import { useEffect } from 'react';
import { useParams } from 'react-router';
import { age, applyBrand, AuthLayout, Badge, cap, Empty, isoDay, Load, PetAvatar, plainDate, SPECIES, useApi, whatsapp } from '@elovet/ui';

export function Passport() {
  const { token } = useParams(); const q = useApi(`/publico/passaporte/${token}`, false); const color = q.data?.clinic.brand_color; useEffect(() => { if (color) applyBrand(color); }, [color]);
  if (q.error?.status === 404) return <AuthLayout title="Passaporte indisponível"><Empty title="Este QR Code foi desativado pelo tutor." /></AuthLayout>;
  return <Load q={q}>{({ pet: p, tutor: t, vaccines, clinic }: any) => <AuthLayout clinic={clinic} title={p.name}><div className="stack public-pass"><div className="row"><PetAvatar species={p.species} src={p.has_photo ? `/publico/passaporte/${token}/foto` : null} size={96} /><p className="grow">{[SPECIES[p.species], p.breed, p.sex && (p.sex === 'femea' ? 'fêmea' : 'macho'), p.color, age(p.birth_date)].filter(Boolean).join(', ')}</p></div>
    {p.allergies && <p><Badge tone="amber">Atenção: {p.allergies}</Badge></p>}
    <section className="card"><h2>Encontrou {p.name}?</h2>{t.phone ? <><p>Avise {t.name}, que cuida {p.sex === 'femea' ? 'dela' : p.sex === 'macho' ? 'dele' : 'deste animal'}.</p><div className="row wrap"><a className="btn solid" href={`tel:${t.phone.replace(/[^\d+]/g, '')}`}>Ligar</a><a className="btn line" href={whatsapp(t.phone, `Olá! Encontrei ${p.name}.`)} target="_blank" rel="noreferrer">WhatsApp</a></div></> : <p>Entre em contato com a {clinic.name}{clinic.phone && <>: <a href={`tel:${clinic.phone}`}>{clinic.phone}</a></>}.</p>}</section>
    <section className="card"><h2>Vacinas</h2>{vaccines.length ? <ul className="list">{vaccines.map((v: any) => <li key={v.vaccine}><div className="grow"><strong>{v.vaccine}</strong><p className="small muted">Aplicada em {plainDate(v.applied_on)}</p></div>{v.next_due_on && <Badge tone={v.next_due_on < isoDay() ? 'amber' : 'green'}>{v.next_due_on < isoDay() ? 'Reforço atrasado' : `Em dia até ${plainDate(v.next_due_on)}`}</Badge>}</li>)}</ul> : <p className="muted">Sem registros.</p>}</section>{p.microchip && <p className="small muted">Microchip {p.microchip}</p>}<p className="small muted">{cap('dados')} informados pelo tutor e pela {clinic.name}.</p></div></AuthLayout>}</Load>;
}
