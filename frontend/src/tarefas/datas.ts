import { hojeSP } from "./status";

// Contas com datas "AAAA-MM-DD" (prazo das tarefas), sem fuso: a data é
// tratada como dia do calendário (UTC só para fazer a conta).

function paraUTC(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

const paraISO = (d: Date) => d.toISOString().slice(0, 10);

export function somarDias(iso: string, n: number) {
  const d = paraUTC(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return paraISO(d);
}

// 0 = domingo … 6 = sábado.
export function diaDaSemana(iso: string) {
  return paraUTC(iso).getUTCDay();
}

// "Sexta" do formulário curto: a próxima sexta depois de hoje (numa sexta,
// a da semana seguinte, para não repetir o "Hoje"); sábado e domingo, a da
// semana seguinte.
export function proximaSexta(hoje = hojeSP()) {
  return somarDias(hoje, (5 - diaDaSemana(hoje) + 7) % 7 || 7);
}

export function atalhosPrazo(hoje = hojeSP()) {
  return [
    { rotulo: "Hoje", valor: hoje },
    { rotulo: "Amanhã", valor: somarDias(hoje, 1) },
    { rotulo: "Sexta", valor: proximaSexta(hoje) },
  ];
}
