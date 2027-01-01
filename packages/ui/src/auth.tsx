import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { post, useApi } from './api.ts';
import { BRAND } from './brand.ts';
import { Check, Empty, Field, Form, Load, Logo, Mark } from './components.tsx';
import { applyBrand } from './theme.ts';

type Scope = 'clinica' | 'tutor';
type Clinic = { name: string; slug: string; has_logo?: boolean };
/** Recarrega a página inteira para que nenhuma leitura da sessão anterior permaneça em memória. */
const enter = (to = '') => { location.assign(`${import.meta.env.BASE_URL.replace(/\/$/, '')}/${to}`); return new Promise(() => {}); };

export function AuthLayout({ title, lead, clinic, children, aside }: { title: string; lead?: ReactNode; clinic?: Clinic | null; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className={`auth ${aside ? 'split' : ''}`}>
      {aside && <aside><Logo /><div>{aside}</div></aside>}
      <main><div className="auth-box"><div className="auth-logo"><Logo clinic={clinic} /></div><h1>{title}</h1>{lead && <p className="lead">{lead}</p>}{children}</div></main>
    </div>
  );
}
export const Terms = () => <Check name="terms" label={<>Li e aceito os <Link to="/termos" target="_blank">termos de uso e a política de privacidade</Link>.</>} />;
export const TermsPage = () => (
  <AuthLayout title="Termos e privacidade"><div className="prose">
    <p><strong>Versão provisória.</strong> Este texto precisa de revisão jurídica antes da operação comercial.</p>
    <p>A clínica decide como usa os dados de atendimento (controladora). O {BRAND} guarda e processa esses dados para a clínica (operador).</p>
    <p>Guardamos seu nome, contato, os dados dos seus animais e o histórico de atendimento. Usamos esses dados para agendar, atender, lembrar cuidados e emitir documentos veterinários.</p>
    <p>Cada clínica acessa somente os próprios registros. Familiares convidados veem os cuidados do animal, mas não veem dados financeiros.</p>
    <p>No aplicativo, em Conta, você pode corrigir e baixar seus dados, pedir cópia do prontuário ou pedir exclusão. Registros clínicos podem ser mantidos quando a lei ou as normas do CFMV exigirem.</p></div></AuthLayout>
);

export function Login({ scope, title, lead, aside, children }: { scope: Scope; title: string; lead?: string; aside?: ReactNode; children?: ReactNode }) {
  return (
    <AuthLayout title={title} lead={lead} aside={aside}>
      <Form submit="Entrar" onSubmit={async (v) => { await post('/auth/entrar', { ...v, scope }); await enter(); }}>
        <Field label="E-mail" name="email" type="email" autoComplete="username" autoFocus /><Field label="Senha" name="password" type="password" autoComplete="current-password" />
      </Form>
      <p className="auth-links"><Link to="/esqueci">Esqueci minha senha</Link></p>{children}
    </AuthLayout>
  );
}
export function Forgot({ scope }: { scope: Scope }) {
  const [sent, set] = useState('');
  if (sent) return <AuthLayout title="Confira seu e-mail" lead={`Se ${sent} tiver uma conta, você receberá um link válido por 1 hora.`}><p className="auth-links"><Link to="/entrar">Voltar para entrar</Link></p></AuthLayout>;
  return <AuthLayout title="Recuperar acesso" lead="Enviaremos um link para você criar uma nova senha."><Form submit="Enviar link" onSubmit={async (v) => { await post('/auth/esqueci', { ...v, scope }); set(v.email!); }}><Field label="E-mail" name="email" type="email" autoComplete="username" autoFocus /></Form><p className="auth-links"><Link to="/entrar">Voltar para entrar</Link></p></AuthLayout>;
}
const PW = 'Pelo menos 10 caracteres. Uma frase curta funciona bem.';
export function Reset() {
  const { token } = useParams(); const [ok, set] = useState(false);
  if (ok) return <AuthLayout title="Senha alterada" lead="As sessões abertas em outros aparelhos foram encerradas."><Link className="btn solid" to="/entrar">Entrar com a nova senha</Link></AuthLayout>;
  return <AuthLayout title="Criar nova senha"><Form submit="Salvar senha" onSubmit={async (v) => { await post('/auth/redefinir', { ...v, token }); set(true); }}><Field label="Nova senha" name="password" type="password" autoComplete="new-password" hint={PW} autoFocus /></Form></AuthLayout>;
}
export const NewPassword = () => <Field label="Crie uma senha" name="password" type="password" autoComplete="new-password" hint={PW} />;

export function Invite() {
  const { token } = useParams(); const q = useApi(`/auth/convite/${token}`, false); const [has, setHas] = useState(false);
  const color = q.data?.clinic.brand_color;
  useEffect(() => { if (color) applyBrand(color); }, [color]);
  if (q.error?.status === 410) return <AuthLayout title="Convite indisponível"><Empty title={q.error.message} /><p className="auth-links"><Link to="/entrar">Já tenho acesso</Link></p></AuthLayout>;
  return <Load q={q}>{(i: any) => {
    const lead = i.kind === 'equipe' ? `Você foi convidado(a) para a equipe da ${i.clinic.name}.` : i.kind === 'tutor' ? `A ${i.clinic.name} preparou seu acesso ao histórico e aos cuidados dos seus animais.` : `Você foi convidado(a) para ajudar nos cuidados de ${i.pets.join(', ')}.`;
    return <AuthLayout clinic={i.clinic} title={i.name ? `Olá, ${i.name.split(' ')[0]}` : 'Você recebeu um convite'} lead={lead}>
      <Form key={String(has)} submit={has ? 'Entrar e aceitar' : 'Criar conta'} onSubmit={async (v) => { await post(`/auth/convite/${token}`, { ...v, has_account: has, terms: v.terms === 'on' }); await enter(); }}>
        {!has && <Field label="Nome" name="name" defaultValue={i.name ?? ''} autoComplete="name" />}
        <Field label="E-mail" name="email" type="email" defaultValue={i.email ?? ''} readOnly={i.kind === 'equipe'} autoComplete="username" />
        {has ? <Field label="Senha" name="password" type="password" autoComplete="current-password" /> : <NewPassword />}<Terms />
      </Form>
      <p className="auth-links"><button type="button" className="link" onClick={() => setHas(!has)}>{has ? 'Ainda não tenho conta' : 'Já tenho uma conta'}</button></p>
    </AuthLayout>;
  }}</Load>;
}
export { enter, Mark as AuthMark };
