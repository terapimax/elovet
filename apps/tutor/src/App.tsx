import { useEffect } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useParams } from 'react-router';
import { Bell, CalendarDays, CircleUser, House, PawPrint, Pill } from 'lucide-react';
import { applyBrand, AuthLayout, BRAND, Button, Empty, enter, Field, Forgot, Form, Invite, Load, Loading, Login, Logo, NewPassword, post, Reset, setTimezone, Terms, TermsPage, useApi } from '@elovet/ui';
import { scrollTop } from './device.tsx';
import { MeCtx, type Me } from './me.ts';
import { Account } from './pages/Account.tsx';
import { Agenda, Book, WaitForm } from './pages/Agenda.tsx';
import { Care } from './pages/Care.tsx';
import { Home } from './pages/Home.tsx';
import { Money } from './pages/Money.tsx';
import { Notices } from './pages/Notices.tsx';
import { Passport } from './pages/Passport.tsx';
import { PetPage, Pets } from './pages/Pets.tsx';

function Register() {
  const { slug } = useParams(); const q = useApi(`/publico/clinica/${slug}`, false); const color = q.data?.brand_color;
  useEffect(() => { if (color) applyBrand(color); }, [color]);
  return <Load q={q}>{(c: any) => <AuthLayout clinic={c} title="Criar sua conta" lead={`Agende e acompanhe os cuidados dos seus animais na ${c.name}.`}>
    <Form submit="Criar conta" onSubmit={async (v) => { await post('/auth/registrar-tutor', { ...v, slug, terms: v.terms === 'on' }); await enter('pets'); }}><Field label="Nome completo" name="name" autoComplete="name" autoFocus /><Field label="Celular com DDD" name="phone" type="tel" autoComplete="tel" /><Field label="E-mail" name="email" type="email" autoComplete="username" /><NewPassword /><Terms /></Form>
    <p className="auth-links small">Já é cliente? Peça um convite à clínica para ver o histórico do seu animal. <Link to="/entrar">Entrar</Link></p></AuthLayout>}</Load>;
}
export function App() {
  return <Routes>
    <Route path="/entrar" element={<Login scope="tutor" title="Entrar" lead="Saúde, agenda e cuidados dos seus animais."><p className="auth-links small muted">Primeiro acesso? Use o link de convite enviado pela sua clínica.</p></Login>} />
    <Route path="/criar/:slug" element={<Register />} /><Route path="/convite/:token" element={<Invite />} /><Route path="/esqueci" element={<Forgot scope="tutor" />} /><Route path="/redefinir/:token" element={<Reset />} /><Route path="/termos" element={<TermsPage />} /><Route path="/p/:token" element={<Passport />} /><Route path="*" element={<Shell />} />
  </Routes>;
}
function Shell() {
  const q = useApi<Me>('/tutor/eu'); const me = q.data; const { pathname } = useLocation(); const petId = pathname.match(/^\/pets\/([^/]+)/)?.[1];
  const clinic = me && (me.clinics.find((c) => c.id === me.pets.find((p) => p.id === petId)?.clinic_id) ?? me.clinics[0]);
  useEffect(() => { applyBrand(clinic?.brand_color); document.title = clinic?.name ?? BRAND; }, [clinic?.brand_color, clinic?.name]);
  useEffect(() => { scrollTop(); }, [pathname]);
  if (q.error?.status === 401) return <Navigate to="/entrar" replace />;
  if (!me) return q.error ? <Empty title="Não foi possível abrir o app" action={<Button onClick={() => q.refetch()}>Tentar de novo</Button>}>{q.error.message}</Empty> : <Loading />;
  if (clinic) setTimezone(clinic.timezone);
  return <MeCtx value={me}><div className="tutor">
    <header className="top"><Link to="/"><Logo clinic={clinic ?? null} /></Link><Link to="/avisos" className="icon-btn bell" aria-label={me.unread ? `Avisos, ${me.unread} não lidos` : 'Avisos'}><Bell size={22} />{me.unread > 0 && <b>{me.unread > 9 ? '9+' : me.unread}</b>}</Link></header>
    <main><Routes>
      <Route index element={<Home />} /><Route path="agenda" element={<Agenda />} /><Route path="agendar" element={<Book />} /><Route path="espera" element={<WaitForm />} /><Route path="cuidados" element={<Care />} /><Route path="pets" element={<Pets />} /><Route path="pets/:id" element={<PetPage />} /><Route path="pets/:id/:tab" element={<PetPage />} /><Route path="financeiro" element={<Money />} /><Route path="avisos" element={<Notices />} /><Route path="conta" element={<Account />} /><Route path="*" element={<Empty title="Página não encontrada" action={<Link className="btn line" to="/">Ir para o início</Link>} />} />
    </Routes></main>
    <nav className="bottom" aria-label="Principal">{([['/', 'Início', House], ['/agenda', 'Agenda', CalendarDays], ['/cuidados', 'Cuidados', Pill], ['/pets', 'Animais', PawPrint], ['/conta', 'Conta', CircleUser]] as const).map(([to, l, I]) => <NavLink key={to} to={to} end={to === '/'}><I size={22} strokeWidth={1.8} aria-hidden="true" />{l}</NavLink>)}</nav>
  </div></MeCtx>;
}
