"use client";

/**
 * Os Contatos de uma Empresa e o admin que ela nunca fica sem (D-08).
 *
 * Vigentes com o selo de admin, o cargo e um ⋯ por linha (Editar cargo…,
 * Tornar admin ou Deixar de ser admin, Trocar admin… e, no fim, Encerrar
 * vínculo, que pede confirmação: crm-44); "Adicionar Contato" (busca na api,
 * sem os já vinculados) com cargo e admin; os encerrados numa lista recolhida
 * com a data de `fim`.
 *
 * Rebaixar ou encerrar o último admin fica desligado ANTES do clique, com a
 * frase da mesma `validarRetiradaDeAdmin` que o endpoint aplica (§10), ao lado
 * do "Trocar admin…", que é a saída. Se a tela estava velha e a api recusar com
 * `ULTIMO_ADMIN`, a recusa aparece com o botão "Trocar admin". Trocar admin é uma chamada só
 * (`POST /empresas/:id/trocar-admin`): o novo admin entra e o antigo é
 * rebaixado na mesma transação.
 *
 * O PENTE FINO (WP5): a recusa da seção sobe para o aviso da ficha (`recusar`),
 * que flutua e não empurra as linhas; a dos diálogos (cargo, Trocar admin) fica
 * DENTRO deles. O formulário de "Adicionar Contato" abre com o foco na busca, tem
 * Cancelar e devolve o foco ao botão, que não o fecha mais (`aria-expanded`).
 * Encerrar o vínculo leva o foco ao "Adicionar Contato": a linha sai da lista
 * com o ⋯ que o tinha.
 *
 * Quem barra de verdade é o backend (D-14): `motivo` só desliga os botões e
 * diz por quê. Todo texto vindo da api é texto React (T-07-30).
 */

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  adminsVigentes,
  nomeDeExibicaoDaEmpresa,
  validarRetiradaDeAdmin,
  type EmpresaDetalhada,
  type VinculoDaEmpresa,
} from "@n1/dominio/crm/empresas";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { editarVinculo, encerrarVinculo, trocarAdminDaEmpresa, vincularContatoAEmpresa } from "@/dados/crm/empresas";
import { CaixaDaRecusa, MensagemDeRecusa } from "@/features/crm/ciclo-de-vida";
import { comoErroDeApi } from "@/features/crm/formulario-de-contato";
import { FORMULARIO_JA_ABERTO } from "@/features/crm/formulario-embutido";
import { SeletorDeRegistro, type RegistroEscolhido } from "@/features/crm/seletor-de-registro";
import { ActionMenu, Button, ConfirmDialog, EmptyState, Field, Painel, Pilula, Section, Select, TextInput, Toggle, formatarNumero, limparTextoDoDominio, type ItemDeMenu } from "@/features/shell/ui";
import { useFormat } from "@/features/shell/use-format";

type Executar = (acao: () => Promise<unknown>, sucesso: string, vinculoId?: string) => Promise<boolean>;

// U-064: o estado do Contato com a palavra do selo ("na lixeira", minúscula, como "está na lixeira" em toda a interface).
const ROTULO_DO_ESTADO_DO_CONTATO = { arquivado: "arquivado", na_lixeira: "na lixeira" } as const;

function RotuloDoContato({ vinculo }: { readonly vinculo: VinculoDaEmpresa }) {
  return (
    <>
      <Link href={`/crm/contatos/${vinculo.contatoId}`} className="app-base underline" style={{ color: "var(--texto)" }}>
        {vinculo.contatoNome}
      </Link>
      {vinculo.contatoEstado !== "ativo" ? <Pilula>{ROTULO_DO_ESTADO_DO_CONTATO[vinculo.contatoEstado]}</Pilula> : null}
    </>
  );
}

/**
 * A linha de um vínculo vigente (crm-44): o Contato, o selo admin, o cargo e
 * "desde", e UM ⋯ "Ações de {Contato}" com Editar cargo…, Tornar admin ou
 * Deixar de ser admin, Trocar admin… e, no fim, separado e em vermelho,
 * Encerrar vínculo (que pede confirmação). Antes eram quatro controles por linha
 * (campo de cargo, chave, Trocar admin, Encerrar) repetindo o admin três vezes.
 * Retirar o último admin fica desligado com a frase do domínio (§10), ao lado do
 * Trocar admin… que é a saída.
 */
function LinhaDeVinculoVigente({
  vinculo,
  editavel,
  motivo,
  motivoDeRetirar,
  onEditarCargo,
  onAlternarAdmin,
  onEncerrar,
  onTrocarAdmin,
}: {
  readonly vinculo: VinculoDaEmpresa;
  readonly editavel: boolean;
  readonly motivo: string | undefined;
  /** Por que este admin não pode sair (o último admin, D-08); `undefined` quando pode. */
  readonly motivoDeRetirar: string | undefined;
  readonly onEditarCargo: (vinculo: VinculoDaEmpresa) => void;
  readonly onAlternarAdmin: (vinculo: VinculoDaEmpresa) => void;
  readonly onEncerrar: (vinculo: VinculoDaEmpresa) => void;
  readonly onTrocarAdmin: (vinculo: VinculoDaEmpresa) => void;
}) {
  const fmt = useFormat();
  const comMotivo = (proprio?: string) => {
    const frase = motivo ?? proprio;
    return frase !== undefined ? { disabledReason: frase } : {};
  };
  const itens: ItemDeMenu[] = [
    { label: "Editar cargo…", onSelect: () => onEditarCargo(vinculo), ...comMotivo() },
    vinculo.admin
      ? { label: "Deixar de ser admin", onSelect: () => onAlternarAdmin(vinculo), ...comMotivo(motivoDeRetirar) }
      : { label: "Tornar admin", onSelect: () => onAlternarAdmin(vinculo), ...comMotivo() },
    ...(vinculo.admin ? [{ label: "Trocar admin…", onSelect: () => onTrocarAdmin(vinculo), ...comMotivo() }] : []),
    { label: "Encerrar vínculo", destructive: true, separador: true, onSelect: () => onEncerrar(vinculo), ...comMotivo(motivoDeRetirar) },
  ];

  return (
    <li className="flex flex-wrap items-center gap-2 py-2" style={{ borderBottom: "1px solid var(--linha-sutil)" }}>
      <RotuloDoContato vinculo={vinculo} />
      {vinculo.admin ? <Pilula tom="info">admin</Pilula> : null}
      {vinculo.cargo ? <span className="app-base">{vinculo.cargo}</span> : null}
      <span className="app-meta min-w-0 flex-1">{vinculo.inicio !== null ? `desde ${fmt.civilDate(vinculo.inicio)}` : null}</span>
      {editavel ? <ActionMenu label={`Ações de ${vinculo.contatoNome}`} items={itens} /> : null}
    </li>
  );
}

/**
 * "Editar cargo…": o cargo do vínculo num diálogo (`PATCH .../contatos/:vinculo`),
 * no lugar do campo solto na linha. A recusa da api (um Papel, a Empresa que saiu
 * do ativo, a rede) fica DENTRO do diálogo, como no "Trocar admin": no aviso da
 * ficha ela ficava atrás do véu, e o "Salvar cargo" voltava sem dizer por quê. Um
 * 409 trava o salvar com a frase; o sucesso fecha e avisa.
 *
 * Desde a segunda passada (U-257) a ficha do Contato usa o MESMO diálogo, no ⋯ de
 * cada Empresa: a peça recebe só o vínculo (a Empresa, o id e o cargo de agora) e o
 * título de quem a abre ("Cargo de Ana Souza" aqui, "Cargo em Alfa" lá).
 */
export function DialogoDeCargo({
  empresaId,
  vinculoId,
  cargoAtual,
  titulo,
  onFechar,
  avisar,
}: {
  readonly empresaId: string;
  readonly vinculoId: string;
  readonly cargoAtual: string | null;
  readonly titulo: string;
  readonly onFechar: () => void;
  readonly avisar: (texto: string) => void;
}) {
  const [cargo, setCargo] = useState(cargoAtual ?? "");
  const [enviando, setEnviando] = useState(false);
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);
  const motivo = enviando
    ? "Gravando o cargo…"
    : recusa && recusa.status === 409
      ? recusa.message
      : cargo.trim() === (cargoAtual ?? "")
        ? "Nada para salvar."
        : undefined;

  const salvar = async () => {
    setRecusa(null);
    setEnviando(true);
    try {
      await editarVinculo(empresaId, vinculoId, { cargo: cargo.trim() });
      avisar("Cargo salvo.");
      onFechar();
    } catch (falha) {
      setRecusa(comoErroDeApi(falha, "Não foi possível salvar o cargo. Tente de novo."));
      setEnviando(false);
    }
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open
      title={titulo}
      description="O cargo aparece na ficha da Empresa e na do Contato."
      confirmLabel="Salvar cargo"
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      confirmCarregando={enviando}
      onConfirm={() => void salvar()}
      onCancel={onFechar}
    >
      <div className="grid gap-3">
        {recusa ? <CaixaDaRecusa erro={recusa} /> : null}
        <Field label="Cargo">
          {(id) => (
            <TextInput
              id={id}
              value={cargo}
              onChange={(texto) => {
                setCargo(texto);
                // Um cargo novo é outra tentativa: a recusa do anterior sai (e o 409 destrava o salvar).
                setRecusa(null);
              }}
            />
          )}
        </Field>
      </div>
    </ConfirmDialog>
  );
}

/**
 * "Trocar admin" (D-08): o novo admin entra e o atual é rebaixado numa transação só.
 *
 * Terceira passada · P3-8 (U-235 b): exportado, como o `DialogoDeCargo` no U-257. A ficha do Contato o abre pela
 * saída da recusa da exclusão ("Trocar o admin de {Empresa}"), com a Empresa lida e o vínculo do Contato que sai:
 * o MESMO diálogo e a mesma rota da ficha da Empresa, nenhuma regra nova.
 */
export function DialogoTrocarAdmin({
  detalhado,
  vinculoAtualId,
  onFechar,
  avisar,
}: {
  readonly detalhado: EmpresaDetalhada;
  readonly vinculoAtualId: string;
  readonly onFechar: () => void;
  readonly avisar: (texto: string) => void;
}) {
  const { empresa, vinculos } = detalhado;
  const admins = adminsVigentes(vinculos);
  const [saindoId, setSaindoId] = useState(vinculoAtualId);
  const [novo, setNovo] = useState<RegistroEscolhido | null>(null);
  const [cargo, setCargo] = useState("");
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);
  const [enviando, setEnviando] = useState(false);

  const saindo = vinculos.find((vinculo) => vinculo.id === saindoId);
  const nomeDeQuemSai = saindo?.contatoNome ?? "o admin atual";
  const motivo = enviando ? "Gravando a troca…" : novo === null ? "Escolha o novo admin." : undefined;

  const trocar = async () => {
    if (novo === null) return;
    setRecusa(null);
    setEnviando(true);
    try {
      await trocarAdminDaEmpresa(empresa.id, {
        vinculoAtualId: saindoId,
        novoAdmin: { contatoId: novo.id, ...(cargo.trim() !== "" ? { cargo: cargo.trim() } : {}) },
      });
      avisar(`${novo.nome} agora administra ${nomeDeExibicaoDaEmpresa(empresa)}.`);
      onFechar();
    } catch (falha) {
      setRecusa(comoErroDeApi(falha, "Não foi possível trocar o admin. Tente de novo."));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open
      wide
      title={`Trocar o admin de ${nomeDeExibicaoDaEmpresa(empresa)}`}
      description={`Uma Empresa nunca fica sem Contato admin. Escolha o novo admin antes de retirar ${nomeDeQuemSai}.`}
      confirmLabel="Trocar admin"
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      onConfirm={() => void trocar()}
      onCancel={onFechar}
    >
      <MensagemDeRecusa erro={recusa} onFechar={() => setRecusa(null)} />
      <div className="grid gap-3 sm:grid-cols-2">
        {admins.length > 1 ? (
          <div className="sm:col-span-2">
            <Field label="Admin que sai">
              {(id) => (
                <Select
                  id={id}
                  value={saindoId}
                  options={admins.map((admin) => ({ value: admin.id, label: admin.contatoNome }))}
                  onChange={setSaindoId}
                />
              )}
            </Field>
          </div>
        ) : null}
        <div className="sm:col-span-2">
          <Field label="Buscar novo admin">
            {(id) => (
              <SeletorDeRegistro
                id={id}
                recurso="contatos"
                rotulo="Buscar novo admin"
                valor={novo}
                onChange={setNovo}
                excluirIds={saindo ? [saindo.contatoId] : []}
              />
            )}
          </Field>
        </div>
        <Field label="Cargo do novo admin">{(id) => <TextInput id={id} value={cargo} onChange={setCargo} />}</Field>
      </div>
    </ConfirmDialog>
  );
}

export function VinculosDaEmpresa({
  detalhado,
  podeEditar,
  motivo,
  avisar,
  recusar,
}: {
  readonly detalhado: EmpresaDetalhada;
  /** Falso quando a Empresa não está ativa: tudo vira leitura. */
  readonly podeEditar: boolean;
  /** A frase de recusa do Papel (D-14): desliga os botões e diz por quê. */
  readonly motivo: string | undefined;
  readonly avisar: (texto: string) => void;
  /**
   * A recusa vai para o aviso da FICHA (`AvisosFlutuantes`, escritor-C-16), com a
   * saída dela ("Trocar admin"); `null` a tira. No topo da seção ela entrava no
   * fluxo, empurrava as linhas uns 58 px e tinha o X de 14 por 20 px.
   */
  readonly recusar: (erro: ErroDeApi | null, acao?: ReactNode) => void;
}) {
  const { empresa, vinculos } = detalhado;
  const fmt = useFormat();
  const [trocando, setTrocando] = useState<string | null>(null);
  const [editandoCargo, setEditandoCargo] = useState<VinculoDaEmpresa | null>(null);
  const [encerrando, setEncerrando] = useState<VinculoDaEmpresa | null>(null);
  const [adicionando, setAdicionando] = useState(false);
  const [contato, setContato] = useState<RegistroEscolhido | null>(null);
  const [cargoNovo, setCargoNovo] = useState("");
  const [adminNovo, setAdminNovo] = useState(false);
  const idDoAdminNovo = useId();
  const idDoFormulario = useId();
  const abrir = useRef<HTMLButtonElement>(null);
  const campoDoContato = useRef<HTMLSpanElement>(null);

  const vigentes = vinculos.filter((vinculo) => vinculo.fim === null);
  const encerrados = vinculos.filter((vinculo) => vinculo.fim !== null);
  const desligado = motivo ? { disabled: true, disabledReason: motivo } : {};

  // O formulário que abre leva o foco à busca do Contato (o foco ficava no botão de origem).
  useEffect(() => {
    if (adicionando) campoDoContato.current?.querySelector("input")?.focus();
  }, [adicionando]);

  /** A saída de `ULTIMO_ADMIN`: o "Trocar admin" do vínculo recusado (ou do primeiro admin). */
  const trocarAdminDaRecusa = (vinculoId: string | null): ReactNode =>
    podeEditar ? (
      <Button size="sm" variant="primary" onClick={() => setTrocando(vinculoId ?? adminsVigentes(vinculos)[0]?.id ?? null)} {...desligado}>
        Trocar admin
      </Button>
    ) : undefined;

  /** Executa uma gravação: limpa a recusa, avisa o sucesso, ou mostra a recusa. `ULTIMO_ADMIN` oferece Trocar admin. */
  const executar: Executar = async (acao, sucesso, vinculoId) => {
    recusar(null);
    try {
      await acao();
      avisar(sucesso);
      return true;
    } catch (falha) {
      const erro = comoErroDeApi(falha, "Não foi possível concluir a ação. Tente de novo.");
      recusar(erro, erro.codigo === "ULTIMO_ADMIN" ? trocarAdminDaRecusa(vinculoId ?? null) : undefined);
      return false;
    }
  };

  /** D-08, igual ao endpoint: retirar o último admin é recusado aqui, sem ir à api. */
  const podeRetirar = (vinculo: VinculoDaEmpresa): boolean => {
    const validacao = validarRetiradaDeAdmin(vinculos, vinculo.id);
    if (validacao.ok) return true;
    recusar(new ErroDeApi(409, validacao.error, { codigo: "ULTIMO_ADMIN", campo: "admin" }), trocarAdminDaRecusa(vinculo.id));
    return false;
  };

  const alternarAdmin = (vinculo: VinculoDaEmpresa) => {
    if (vinculo.admin && !podeRetirar(vinculo)) return;
    void executar(
      () => editarVinculo(empresa.id, vinculo.id, { admin: !vinculo.admin }),
      vinculo.admin ? `${vinculo.contatoNome} não é mais admin.` : `${vinculo.contatoNome} agora é admin.`,
      vinculo.id,
    );
  };

  /** Encerrar pede confirmação (destrutiva no ⋯); o último admin nem chega aqui (o item fica desligado com a frase). */
  const pedirEncerramento = (vinculo: VinculoDaEmpresa) => {
    if (vinculo.admin && !podeRetirar(vinculo)) return;
    setEncerrando(vinculo);
  };

  const encerrar = async () => {
    if (encerrando === null) return;
    const vinculo = encerrando;
    setEncerrando(null);
    const deuCerto = await executar(() => encerrarVinculo(empresa.id, vinculo.id), `Vínculo com ${vinculo.contatoNome} encerrado.`, vinculo.id);
    // A linha vai para "Vínculos encerrados" e leva junto o ⋯ que tinha o foco (C7): ele vai ao "Adicionar Contato".
    if (deuCerto) abrir.current?.focus();
  };

  /** D-08 antes do clique: por que este vínculo não pode deixar de ser admin (o último admin), ou `undefined`. */
  const motivoDeRetirar = (vinculo: VinculoDaEmpresa): string | undefined => {
    if (!vinculo.admin) return undefined;
    const validacao = validarRetiradaDeAdmin(vinculos, vinculo.id);
    return validacao.ok ? undefined : limparTextoDoDominio(validacao.error);
  };

  /** Fechar o formulário (Cancelar ou depois de vincular) descarta o rascunho e devolve o foco ao botão que o abriu. */
  const fecharFormulario = () => {
    setContato(null);
    setCargoNovo("");
    setAdminNovo(false);
    setAdicionando(false);
    abrir.current?.focus();
  };

  const adicionar = async () => {
    if (contato === null) return;
    const deuCerto = await executar(
      () =>
        vincularContatoAEmpresa(empresa.id, {
          contatoId: contato.id,
          ...(cargoNovo.trim() !== "" ? { cargo: cargoNovo.trim() } : {}),
          admin: adminNovo,
        }),
      `${contato.nome} vinculado.`,
    );
    if (deuCerto) fecharFormulario();
  };

  // Com o formulário aberto o botão da seção não o fecha (fechava e descartava o que foi digitado): quem fecha é o Cancelar.
  const motivoDoBotao = motivo ?? (adicionando ? FORMULARIO_JA_ABERTO : undefined);

  return (
    <Section
      title="Contatos"
      count={vigentes.length}
      action={
        podeEditar ? (
          <Button
            ref={abrir}
            size="sm"
            onClick={() => setAdicionando(true)}
            aria-expanded={adicionando}
            {...(adicionando ? { "aria-controls": idDoFormulario } : {})}
            {...(motivoDoBotao ? { disabled: true, disabledReason: motivoDoBotao } : {})}
          >
            Adicionar Contato
          </Button>
        ) : undefined
      }
    >
      {adicionando && podeEditar ? (
        <Painel id={idDoFormulario} className="mb-3 grid gap-3 p-4 sm:grid-cols-[1fr_12rem_auto_auto] sm:items-end">
          <Field label="Buscar Contato a vincular">
            {(id) => (
              <span ref={campoDoContato} className="contents">
                <SeletorDeRegistro
                  id={id}
                  recurso="contatos"
                  rotulo="Buscar Contato a vincular"
                  valor={contato}
                  onChange={setContato}
                  excluirIds={vigentes.map((vinculo) => vinculo.contatoId)}
                />
              </span>
            )}
          </Field>
          <Field label="Cargo do novo vínculo">{(id) => <TextInput id={id} value={cargoNovo} onChange={setCargoNovo} />}</Field>
          <span className="flex items-center gap-1 pb-2">
            <span id={idDoAdminNovo} className="app-meta">
              Admin
            </span>
            <Toggle checked={adminNovo} onChange={setAdminNovo} labelledBy={idDoAdminNovo} />
          </span>
          <span className="flex items-center gap-2">
            <Button variant="ghost" onClick={fecharFormulario}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => void adicionar()}
              {...(contato === null ? { disabled: true, disabledReason: "Escolha o Contato." } : {})}
            >
              Adicionar
            </Button>
          </span>
        </Painel>
      ) : null}

      {vinculos.length === 0 ? (
        <EmptyState compact title="Esta Empresa não tem Contatos vinculados." hint="Adicione o primeiro com “Adicionar Contato”." />
      ) : (
        <Painel className="px-4">
          <ul>
            {vigentes.map((vinculo) => (
              <LinhaDeVinculoVigente
                key={vinculo.id}
                vinculo={vinculo}
                editavel={podeEditar}
                motivo={motivo}
                motivoDeRetirar={motivoDeRetirar(vinculo)}
                onEditarCargo={setEditandoCargo}
                onAlternarAdmin={alternarAdmin}
                onEncerrar={pedirEncerramento}
                onTrocarAdmin={(alvo) => setTrocando(alvo.id)}
              />
            ))}
          </ul>
          {encerrados.length > 0 ? (
            <details className="py-2">
              <summary className="app-meta cursor-pointer">{`Vínculos encerrados (${formatarNumero(encerrados.length)})`}</summary>
              <ul>
                {encerrados.map((vinculo) => (
                  <li key={vinculo.id} className="flex flex-wrap items-center gap-2 py-2">
                    <RotuloDoContato vinculo={vinculo} />
                    {vinculo.cargo ? <span className="app-base">{vinculo.cargo}</span> : null}
                    {vinculo.admin ? <Pilula tom="info">admin</Pilula> : null}
                    <span className="app-meta">{vinculo.fim !== null ? `encerrado em ${fmt.civilDate(vinculo.fim)}` : null}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </Painel>
      )}

      {trocando !== null ? (
        <DialogoTrocarAdmin detalhado={detalhado} vinculoAtualId={trocando} onFechar={() => setTrocando(null)} avisar={avisar} />
      ) : null}
      {editandoCargo !== null ? (
        <DialogoDeCargo
          empresaId={empresa.id}
          vinculoId={editandoCargo.id}
          cargoAtual={editandoCargo.cargo}
          titulo={`Cargo de ${editandoCargo.contatoNome}`}
          onFechar={() => setEditandoCargo(null)}
          avisar={avisar}
        />
      ) : null}
      <ConfirmDialog
        open={encerrando !== null}
        title={encerrando ? `Encerrar o vínculo com ${encerrando.contatoNome}?` : "Encerrar o vínculo?"}
        description={`${encerrando?.contatoNome ?? "O Contato"} deixa de constar entre os Contatos de ${nomeDeExibicaoDaEmpresa(empresa)}. O Contato continua existindo, e o vínculo fica em “Vínculos encerrados”.`}
        confirmLabel="Encerrar vínculo"
        destructive
        onConfirm={() => void encerrar()}
        onCancel={() => setEncerrando(null)}
      />
    </Section>
  );
}
