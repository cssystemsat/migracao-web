import { useRef, useState, type FormEvent } from "react";
import { api } from "../../api";
import { Botao } from "../../componentes/Botao";
import { Modal } from "../../componentes/Modal";
import { json, mensagem } from "../configuracoes/dados";
import { AvatarConta } from "./AvatarConta";
import { CorteFoto } from "./CorteFoto";
import { aplicarFotoNoTopbar, aplicarNomeNoTopbar, doisDigitos, MESES, type PerfilProprio, type Resposta } from "./dados";
import { ModalMinhaSenha } from "./ModalMinhaSenha";

// Editar minha conta (engrenagem da tela). A foto é gravada na hora pelo
// ajuste (PUT /api/app-usuario/foto); o formulário salva o resto.
export function ModalMinhaConta({ perfil, aoFechar, aoMudar }: {
  perfil: PerfilProprio; aoFechar: () => void; aoMudar: (p: PerfilProprio) => void;
}) {
  const [exibicao, setExibicao] = useState(perfil.nome_responsavel || "");
  const [nome, setNome] = useState(perfil.nome || "");
  const [sobrenome, setSobrenome] = useState(perfil.sobrenome || "");
  const [mesIni, diaIni] = (perfil.aniversario || "").split("-");
  const [dia, setDia] = useState(diaIni || "");
  const [mes, setMes] = useState(mesIni || "");
  const [telefone, setTelefone] = useState(perfil.telefone_profissional || "");
  const [email, setEmail] = useState(perfil.email || "");
  const [foto, setFoto] = useState(perfil.foto || "");
  const [msg, setMsg] = useState<{ texto: string; erro: boolean } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [imgCorte, setImgCorte] = useState<HTMLImageElement | null>(null);
  const [senha, setSenha] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);

  const escolherArquivo = (f: File | undefined) => {
    if (!f) return;
    const leitor = new FileReader();
    leitor.onload = () => {
      const img = new Image();
      img.onload = () => setImgCorte(img);
      img.onerror = () => window.alert("Não foi possível abrir essa imagem.");
      img.src = String(leitor.result);
    };
    leitor.readAsDataURL(f);
  };

  const salvarFoto = async (nova: string) => {
    try {
      const d = await api<Resposta>("/api/app-usuario/foto", json("PUT", { foto: nova }));
      if (!d.ok) { window.alert(`Erro ao salvar a foto: ${d.error || "falha desconhecida"}`); return; }
      setFoto(nova);
      aplicarFotoNoTopbar(nova);
      aoMudar({ ...perfil, foto: nova });
      setImgCorte(null);
    } catch (e) {
      window.alert(`Erro ao salvar a foto: ${mensagem(e)}`);
    }
  };

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setMsg({ texto: "Salvando...", erro: false });
    setSalvando(true);
    try {
      const d = await api<Resposta<{ perfil: PerfilProprio }>>("/api/app-usuario/perfil", json("PUT", {
        nome_responsavel: exibicao.trim(), nome: nome.trim(), sobrenome: sobrenome.trim(),
        aniversario: dia && mes ? `${mes}-${dia}` : "",
        telefone_profissional: telefone.trim(), email: email.trim(), foto,
      }));
      if (!d.ok) { setMsg({ texto: d.error || "Falha ao salvar.", erro: true }); return; }
      setMsg({ texto: "Dados salvos com sucesso.", erro: false });
      aplicarFotoNoTopbar(foto);
      aplicarNomeNoTopbar(d.perfil);
      aoMudar({ ...perfil, ...d.perfil, foto });
    } catch (err) {
      setMsg({ texto: mensagem(err), erro: true });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <>
      <Modal titulo="Editar minha conta" aoFechar={aoFechar}>
        <div className="minha-conta-corpo">
          <div className="minha-conta-foto-bloco">
            <button type="button" className="minha-conta-foto" title="Alterar foto de perfil" onClick={() => arquivo.current?.click()}>
              <AvatarConta foto={foto} tamanho={29} />
            </button>
            <input ref={arquivo} type="file" accept="image/*" hidden aria-label="Arquivo da foto"
              onChange={(e) => { escolherArquivo(e.target.files?.[0]); e.target.value = ""; }} />
            <Botao onClick={() => arquivo.current?.click()}>Trocar foto</Botao>
          </div>

          <form className="minha-conta-form" onSubmit={salvar}>
            <label className="campo-migracao">
              <span>Nome de exibição</span>
              <input type="text" maxLength={80} value={exibicao} onChange={(e) => setExibicao(e.target.value)} data-autofoco />
              <small className="placeholder">Aparece no topo, nos clientes e nos filtros.</small>
            </label>
            <label className="campo-migracao"><span>Nome</span><input type="text" maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} /></label>
            <label className="campo-migracao"><span>Sobrenome</span><input type="text" maxLength={80} value={sobrenome} onChange={(e) => setSobrenome(e.target.value)} /></label>
            <div className="campo-migracao">
              <span>Data de aniversário</span>
              <div className="minha-conta-aniversario">
                <select value={dia} onChange={(e) => setDia(e.target.value)} aria-label="Dia do aniversário">
                  <option value="">Dia</option>
                  {Array.from({ length: 31 }, (_, i) => <option key={i} value={doisDigitos(i + 1)}>{i + 1}</option>)}
                </select>
                <select value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mês do aniversário">
                  <option value="">Mês</option>
                  {MESES.map((m, i) => <option key={m} value={doisDigitos(i + 1)}>{m}</option>)}
                </select>
              </div>
            </div>
            <label className="campo-migracao"><span>Login (usuário)</span><input type="text" value={perfil.usuario || ""} disabled /></label>
            <label className="campo-migracao"><span>Telefone profissional</span>
              <input type="text" placeholder="DDD DDI Número (ex.: 11 55 999998888)" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
            </label>
            <label className="campo-migracao"><span>E-mail</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <div className="minha-conta-acoes">
              <Botao papel="primary" type="submit" carregando={salvando}>Salvar</Botao>
              <Botao onClick={() => setSenha(true)}>Trocar minha senha</Botao>
            </div>
            {msg ? <p className={`placeholder${msg.erro ? " erro" : ""}`} role="status">{msg.texto}</p> : null}
          </form>
        </div>
      </Modal>
      {imgCorte ? <CorteFoto img={imgCorte} aoCancelar={() => setImgCorte(null)} aoSalvar={salvarFoto} /> : null}
      {senha ? <ModalMinhaSenha aoFechar={() => setSenha(false)} /> : null}
    </>
  );
}
