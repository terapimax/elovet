import { useEffect } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router';
import { BedDouble, CalendarDays, LogOut, PawPrint, Settings, Sun, Wallet } from 'lucide-react';
import { applyBrand, BRAND, Check, Field, Forgot, Form, AuthLayout, Invite, Loading, Login, Logo, NewPassword, post, Reset, setTimezone, signOut, Terms, TermsPage, useApi, useAct, enter, Empty, Button } from '@elovet/ui';
import { MeCtx, type Me } from './me.ts';
import { Today } from './pages/Today.tsx';
import { Agenda } from './pages/Agenda.tsx';
import { Patients } from './pages/Patients.tsx';
import { Patient } from './pages/Patient.tsx';
import { RecordPage } from './pages/Record.tsx';
import { Stays } from './pages/Stays.tsx';
import { Finance } from './pages/Finance.tsx';
import { SettingsPage } from './pages/Settings.tsx';
import { useState } from 'react';

const Pitch = () => <><h2>Clínica e tutor no mesmo cuidado.</h2><p>O que a equipe registra chega ao aplicativo do tutor. O que o tutor responde volta para a sua central de pendências.</p></>;

function Register() {
  const [vet, setVet] = useState(true);
  return <AuthLayout title="Cadastrar clínica" lead="Você será o primeiro administrador." aside={<Pitch />}>
    <Form submit="Criar clínica" onSubmit={async (v) => { await post('/auth/registrar-clinica', { ...v, is_vet: vet, terms: v.terms === 'on' }); await enter(); }}>
      <Field label="Nome da clínica" name="clinic_name" autoFocus /><Field label="Seu nome" name="name" autoComplete="name" /><Field label="E-mail" name="email" type="email" autoComplete="username" /><NewPassword />
      <Check name="is_vet" label="Atendo como médico(a)-veterinário(a)" checked={vet} onChange={(e) => setVet(e.target.checked)} />
      {vet && <Field label="CRMV" name="crmv" placeholder="SP 12345" />}<Terms />
    </Form><p className="auth-links">Já tem acesso? <Link to="/entrar">Entrar</Link></p></AuthLayout>;
}

export function App() {
  return <Routes>
    <Route path="/entrar" element={<Login scope="clinica" title="Entrar no painel" aside={<Pitch />}><p className="auth-links">Nova por aqui? <Link to="/cadastrar">Cadastrar clínica</Link></p><p className="auth-links small">É tutor? <a href="/app/">Abrir o aplicativo</a></p></Login>} />
    <Route path="/cadastrar" element={<Register />} /><Route path="/esqueci" element={<Forgot scope="clinica" />} /><Route path="/redefinir/:token" element={<Reset />} /><Route path="/convite/:token" element={<Invite />} /><Route path="/termos" element={<TermsPage />} />
    <Route path="*" element={<Shell />} />
  </Routes>;
}

function Shell() {
  const q = useApi<Me>('/clinica/eu'); const { act } = useAct(); const { pathname } = useLocation();
  const me = q.data;
  if (me) setTimezone(me.clinic.timezone);
  useEffect(() => { if (me) { applyBrand(me.clinic.brand_color); document.title = `${me.clinic.name} · ${BRAND}`; } }, [me?.clinic.brand_color, me?.clinic.name]);
  useEffect(() => { scrollTo(0, 0); }, [pathname]);
  if (q.error?.status === 401) return <Navigate to="/entrar" replace />;
  if (!me) return q.error ? <Empty title="Não foi possível abrir o painel" action={<Button onClick={() => q.refetch()}>Tentar de novo</Button>}>{q.error.message}</Empty> : <Loading />;
  const nav = [['/', 'Hoje', Sun], ['/agenda', 'Agenda', CalendarDays], ['/pacientes', 'Pacientes', PawPrint], ...(me.can.clinical ? [['/internacao', 'Internação', BedDouble]] : []), ['/financeiro', 'Financeiro', Wallet], ...(me.can.admin ? [['/configuracoes', 'Ajustes', Settings]] : [])] as [string, string, typeof Sun][];
  return <MeCtx value={me}><div className="shell">
    <aside className="side">
      <Link to="/" className="side-logo"><Logo clinic={{ name: me.clinic.name, slug: me.clinic.slug, has_logo: !!me.clinic.logo_file_id }} /></Link>
      <nav aria-label="Principal">{nav.map(([to, l, I]) => <NavLink key={to} to={to} end={to === '/'}><I size={20} strokeWidth={1.8} aria-hidden="true" /><span>{l}</span></NavLink>)}</nav>
      <div className="side-user">
        {me.clinics.length > 1 && <select aria-label="Clínica" value={me.clinic.id} onChange={(e) => act(() => post('/clinica/trocar', { clinic_id: e.target.value })).then((ok) => { if (ok) location.assign('/'); })}>{me.clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
        <div className="row"><div className="grow"><strong>{me.user.name}</strong></div><button type="button" className="icon-btn" aria-label="Sair" title="Sair" onClick={async () => { await signOut('clinica'); location.assign('/entrar'); }}><LogOut size={18} /></button></div>
      </div>
    </aside>
    <main className="page"><div className="mobile-top"><Logo clinic={{ name: me.clinic.name, slug: me.clinic.slug, has_logo: !!me.clinic.logo_file_id }} /><button type="button" className="icon-btn" aria-label="Sair da conta" onClick={async () => { await signOut('clinica'); location.assign('/entrar'); }}><LogOut size={18} /></button></div><Routes>
      <Route index element={<Today />} /><Route path="agenda" element={<Agenda />} /><Route path="pacientes" element={<Patients />} /><Route path="pacientes/:id" element={<Patient />} /><Route path="pacientes/:id/prontuario/:rid" element={<RecordPage />} />
      <Route path="internacao" element={<Stays />} /><Route path="financeiro" element={<Finance />} /><Route path="configuracoes" element={<SettingsPage />} />
      <Route path="*" element={<Empty title="Página não encontrada" action={<Link className="btn line" to="/">Voltar ao início</Link>} />} />
    </Routes></main>
  </div></MeCtx>;
}
