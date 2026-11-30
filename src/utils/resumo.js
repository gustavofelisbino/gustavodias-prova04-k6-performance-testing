/**
 * Gera um resumo em Markdown da execução do k6.
 * Publicado no "Job Summary" do GitHub Actions e salvo em src/output/resumo.md.
 */

const IUCN = {
  NT: '🟢 NT — Quase ameaçada',
  VU: '🟡 VU — Vulnerável',
  EN: '🟠 EN — Em perigo',
  CR: '🔴 CR — Criticamente em perigo',
  EW: '⚫ EW — Extinta na natureza'
};

const ms = valor => `${Number(valor || 0).toFixed(2)} ms`;
const pct = valor => `${(Number(valor || 0) * 100).toFixed(2)}%`;
const status = ok => (ok ? '✅' : '❌');

const thresholdOk = metrica =>
  Object.values((metrica && metrica.thresholds) || {}).every(t => t.ok);

export function gerarResumoMarkdown(data, especies, slaMs) {
  const m = data.metrics;
  const duracao = m.http_req_duration.values;
  const falhas = m.http_req_failed.values;
  const requisicoes = m.http_reqs.values;
  const integras = m.especies_integras
    ? m.especies_integras.values
    : { rate: 0 };
  const checks = m.checks ? m.checks.values : { rate: 0 };
  const vusMax = m.vus_max ? m.vus_max.values.max : 0;
  const recebidoMb = m.data_received
    ? (m.data_received.values.count / 1024 / 1024).toFixed(2)
    : '0';
  const duracaoTeste = (data.state.testRunDurationMs / 1000).toFixed(1);

  const aprovado = Object.values(m).every(thresholdOk);

  const linhasEspecies = especies
    .map(e => {
      const sub = m[`http_req_duration{especie:${e.key}}`];
      const v = sub ? sub.values : {};
      return `| ${e.nomePopular} | [*${e.nomeCientifico}*](https://www.gbif.org/species/${e.key}) | ${IUCN[e.iucn] || e.iucn} | ${ms(v.med)} | ${ms(v['p(90)'])} | ${ms(v.max)} | ${status(thresholdOk(sub))} |`;
    })
    .join('\n');

  return `# 🐆 Fauna Brasileira Ameaçada — Resultado do Teste de Carga

**Resultado geral:** ${aprovado ? '✅ APROVADO — todos os thresholds atendidos' : '❌ REPROVADO — algum threshold foi violado'}

## Thresholds da prova

| Critério | Meta | Obtido | Status |
|---|---|---|---|
| 90% das respostas abaixo de ${slaMs}ms | p(90) < ${slaMs}ms | ${ms(duracao['p(90)'])} | ${status(thresholdOk(m.http_req_duration))} |
| Requisições com erro | < 25% | ${pct(falhas.rate)} | ${status(thresholdOk(m.http_req_failed))} |

## Visão geral da execução

| Métrica | Valor |
|---|---|
| Duração do teste | ${duracaoTeste} s |
| VUs máximos | ${vusMax} |
| Requisições | ${requisicoes.count} (${Number(requisicoes.rate).toFixed(2)} req/s) |
| Latência média / mediana | ${ms(duracao.avg)} / ${ms(duracao.med)} |
| Latência p(90) / p(95) / máx | ${ms(duracao['p(90)'])} / ${ms(duracao['p(95)'])} / ${ms(duracao.max)} |
| Checks aprovados | ${pct(checks.rate)} |
| Espécies íntegras (HTTP + conteúdo) | ${pct(integras.rate)} |
| Dados recebidos | ${recebidoMb} MB |

## Latência por espécie

| Espécie | Nome científico | Categoria IUCN | Mediana | p(90) | Máx | SLA |
|---|---|---|---|---|---|---|
${linhasEspecies}
`;
}
