/**
 * Fauna Brasileira Ameaçada — Teste de carga na API do GBIF
 * (Global Biodiversity Information Facility).
 *
 * Cada VU representa um pesquisador consultando uma espécie ameaçada da fauna
 * brasileira (onça-pintada, mico-leão-dourado, ararinha-azul...) via
 * GET /v1/species/{key}. Além do status HTTP, o teste valida que a API devolve
 * exatamente a espécie solicitada: chave, nome científico, taxonomia
 * (reino, classe, família) e status taxonômico.
 *
 * Documentação da API: https://techdocs.gbif.org/en/openapi/v1/species
 */
import { htmlReport } from 'https://raw.githubusercontent.com/benc-uk/k6-reporter/latest/dist/bundle.js';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.1/index.js';
import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Counter, Rate, Trend } from 'k6/metrics';
import { gerarResumoMarkdown } from '../utils/resumo.js';

const BASE_URL = 'https://api.gbif.org/v1';
const SLA_MS = 6800;

// Massa de dados carregada uma única vez e compartilhada entre todos os VUs
const especies = new SharedArray('especies-ameacadas', () =>
  JSON.parse(open('../data/especies-ameacadas.json'))
);

// Métricas customizadas
export const tempoConsultaEspecie = new Trend('tempo_consulta_especie', true);
export const especiesIntegras = new Rate('especies_integras');
export const especiesConsultadas = new Counter('especies_consultadas');

// SLA individual por espécie: gera uma tabela de latência por espécie no relatório
const thresholdsPorEspecie = especies.reduce((acc, especie) => {
  acc[`http_req_duration{especie:${especie.key}}`] = [`p(90)<${SLA_MS}`];
  return acc;
}, {});

export const options = {
  scenarios: {
    pesquisadores: {
      executor: 'ramping-vus',
      // Rampa: inicia com 7 VUs, máximo de 92 VUs, total de 3,5 minutos
      startVUs: 7,
      stages: [
        { duration: '1m30s', target: 92 }, // ramp-up: 7 → 92 VUs
        { duration: '1m', target: 92 }, // pico: 92 VUs sustentados
        { duration: '1m', target: 0 } // ramp-down: 92 → 0 VUs
      ],
      gracefulRampDown: '10s'
    }
  },
  thresholds: {
    // 90% das respostas com tempo abaixo de 6800ms
    http_req_duration: [`p(90)<${SLA_MS}`],
    // Menos de 25% das requisições retornando erro
    http_req_failed: ['rate<0.25'],
    // Mesmo SLA aplicado à métrica customizada e a cada espécie
    tempo_consulta_especie: [`p(90)<${SLA_MS}`],
    ...thresholdsPorEspecie
  }
};

export default function () {
  const especie = especies[Math.floor(Math.random() * especies.length)];

  const res = http.get(`${BASE_URL}/species/${especie.key}`, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'k6-performance-testing (projeto academico)'
    },
    // Agrupa todas as URLs sob um único nome e identifica a espécie
    tags: { name: 'GET /v1/species/{key}', especie: String(especie.key) }
  });

  tempoConsultaEspecie.add(res.timings.duration);
  especiesConsultadas.add(1, { classe: especie.classe, iucn: especie.iucn });

  let corpo = {};
  try {
    corpo = res.status === 200 ? res.json() : {};
  } catch (e) {
    corpo = {}; // corpo inválido: os checks de conteúdo vão falhar
  }

  const sucessoHttp = check(res, {
    'status é 200': r => r.status === 200,
    'responde dentro do SLA de 6800ms': r => r.timings.duration < SLA_MS,
    'Content-Type é JSON': r =>
      (r.headers['Content-Type'] || '').includes('application/json')
  });

  const conteudoIntegro = check(corpo, {
    'retorna a espécie solicitada (key)': c => c.key === especie.key,
    'nome científico confere': c => c.canonicalName === especie.nomeCientifico,
    'taxonomia confere (reino, classe e família)': c =>
      c.kingdom === 'Animalia' &&
      c.class === especie.classe &&
      c.family === especie.familia,
    'espécie aceita pela taxonomia (ACCEPTED/SPECIES)': c =>
      c.taxonomicStatus === 'ACCEPTED' && c.rank === 'SPECIES'
  });

  especiesIntegras.add(sucessoHttp && conteudoIntegro);

  // Think time de 1 a 3s: tempo de leitura da ficha da espécie.
  // No pico: 92 VUs / ~2,2s por iteração ≈ 42 req/s.
  sleep(1 + Math.random() * 2);
}

export function handleSummary(data) {
  return {
    './src/output/index.html': htmlReport(data, {
      title: 'Fauna Brasileira Ameaçada — Relatório de Performance k6'
    }),
    './src/output/resumo.md': gerarResumoMarkdown(data, especies, SLA_MS),
    stdout: textSummary(data, { indent: ' ', enableColors: true })
  };
}
