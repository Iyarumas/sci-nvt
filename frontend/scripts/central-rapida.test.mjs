import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// Telas da central: salvar um registro não pode baixar de novo o cadastro nem o histórico inteiro.
// Executa os services e o apiClient reais com HTTP em memória; nenhum dado de produção é usado.
// Filtro do servidor direto do código-fonte: não depende de o backend já estar compilado.
const sqlModule = { exports: {} };
new Function('exports', 'require', 'module', ts.transpileModule(
  fs.readFileSync(path.resolve(import.meta.dirname, '../../backend/src/common/utils/sql.ts'), 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } },
).outputText)(sqlModule.exports, () => ({ BadRequestException: Error }), sqlModule);
const { buildPostgrestOrSql } = sqlModule.exports;
const srcRoot = path.resolve(import.meta.dirname, '..', 'src');

function harness(tabelas) {
  const pedidos = [];
  let segurar = null;
  const modulos = new Map();
  const compara = {
    eq: (a, b) => a === b, gte: (a, b) => a >= b, lte: (a, b) => a <= b,
  };
  const context = vm.createContext({
    console, structuredClone, FormData, Blob, Event, URLSearchParams,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async (url, init) => {
      const [, tabela, acao] = new URL(url).pathname.match(/\/data\/([^/]+)\/([^/]+)$/);
      const body = JSON.parse(init.body);
      pedidos.push({ tabela, acao, body });
      let linhas = (tabelas[tabela] || []).filter(l => (body.filters || []).every(f => compara[f.operator](l[f.column], f.value))
        && (body.or || []).every(ou => ou.split(',').some(parte => {
          const [, coluna, valor] = parte.match(/^(\w+)\.like\.(.+)%$/);
          return String(l[coluna] || '').startsWith(valor);
        })));
      if (acao === 'insert') {
        linhas = [{ id: `novo-${tabelas[tabela].length}`, ...body.payload }];
        tabelas[tabela].push(...linhas);
      }
      const texto = JSON.stringify({ data: linhas, error: null });
      if (acao === 'query' && segurar) { const espera = segurar; segurar = null; await espera; }
      return new Response(texto, { headers: { 'content-type': 'application/json' } });
    },
  });
  function carregar(arquivo) {
    if (modulos.has(arquivo)) return modulos.get(arquivo).exports;
    const module = { exports: {} };
    modulos.set(arquivo, module);
    const js = ts.transpileModule(fs.readFileSync(arquivo, 'utf8').replaceAll('import.meta.env', '({})'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }, fileName: arquivo,
    }).outputText;
    vm.runInContext(`(function(exports, require, module){${js}\n})`, context, { filename: arquivo })(
      module.exports, spec => carregar(path.resolve(path.dirname(arquivo), `${spec}.ts`)), module,
    );
    return module.exports;
  }
  const mod = nome => carregar(path.join(srcRoot, nome));
  return {
    pedidos, segurarProxima: p => { segurar = p; },
    consultas: tabela => pedidos.filter(p => p.tabela === tabela && p.acao === 'query').length,
    ...mod('services/bombeiroService.ts'), ...mod('services/ocorrenciaService.ts'),
    ...mod('services/conferenciaService.ts'), ...mod('utils/plantaoRegistros.ts'),
    ...mod('utils/auditoria.ts'), apiFetch: mod('lib/apiClient.ts').apiFetch,
  };
}

const ocorrencia = (id, extra = {}) => ({
  id, data: '2026-12-28', hora: '20:00', equipe: 'Delta', titulo: id, descricao: 'x', local: '2026-12-28', numero: '', ...extra,
});
const novaOcorrencia = {
  tipoDocumento: 'BONA', numero: '', data: '2026-12-28', hora: '21:00', equipe: 'Delta', turno: '', categoria: 'Outros',
  titulo: 'Nova', descricao: 'y', local: '2026-12-28', envolvidos: '', acoesTomadas: '', status: 'Aberta', fotos: [], createdBy: 'central',
};
const novaConferencia = {
  tipo: 'Inspeção Operacional', itemId: '', itemNome: 'Pista', dataConferencia: '2026-12-28T21:00:00', equipe: 'Delta',
  itens: [], resultadoFinal: 'Aprovado', observacoes: 'ok', dataProximaInspecao: '2026-12-28', createdBy: 'central',
};
const base = () => ({ bombeiros: [{ id: 'b1', nome_completo: 'Pessoa Um', nome_guerra: 'Um' }], ocorrencias_operacionais: [], conferencias: [], epis: [] });

test('cadastro das telas da central vem sem foto e com quem já saiu', async () => {
  const h = harness({ ...base(), bombeiros: [{ id: 'b1', nome_guerra: 'Um' }, { id: 'b2', nome_guerra: 'Dois', data_desligamento: '2026-12-01' }] });
  const lista = await h.listarBombeirosSemFoto();
  const colunas = h.pedidos[0].body.select.split(',').map(c => c.trim());
  assert.ok(!colunas.includes('foto') && !colunas.includes('*') && !colunas.includes('cpf'));
  for (const c of ['nome_completo', 'nome_guerra', 'cargo', 'equipe', 'email', 'data_desligamento']) assert.ok(colunas.includes(c), c);
  assert.equal(lista.length, 2);
});

test('salvar ocorrência ou inspeção refaz só a própria lista', async () => {
  const h = harness(base());
  const abrir = () => Promise.all([h.listarBombeirosSemFoto(), h.listarOcorrencias(), h.listarConferencias()]);
  await abrir();
  await h.criarOcorrencia(novaOcorrencia);
  const [, ocorrencias] = await abrir();
  assert.equal(ocorrencias.length, 1, 'O registro novo aparece na hora');
  assert.deepEqual(['bombeiros', 'ocorrencias_operacionais', 'conferencias'].map(h.consultas), [1, 2, 1]);
  await h.criarConferencia(novaConferencia);
  const [, , conferencias] = await abrir();
  assert.equal(conferencias.length, 1);
  assert.deepEqual(['bombeiros', 'ocorrencias_operacionais', 'conferencias'].map(h.consultas), [1, 2, 2]);
});

test('gravar nas outras tabelas continua limpando tudo', async () => {
  const h = harness(base());
  await h.listarBombeirosSemFoto();
  await h.apiFetch('/data/epis/insert', { method: 'POST', body: JSON.stringify({ payload: { id: 'e' } }) });
  await h.listarBombeirosSemFoto();
  assert.equal(h.consultas('bombeiros'), 2);
});

test('consulta que estava no meio do caminho ao salvar não fica guardada', async () => {
  const h = harness(base());
  let soltar;
  h.segurarProxima(new Promise(r => { soltar = r; }));
  const antiga = h.listarOcorrencias();
  await h.criarOcorrencia(novaOcorrencia);
  soltar();
  assert.equal((await antiga).length, 0);
  assert.equal((await h.listarOcorrencias()).length, 1);
});

test('buscar só o plantão traz os mesmos registros do histórico inteiro', async () => {
  const h = harness({
    ...base(),
    ocorrencias_operacionais: [
      ocorrencia('noite'),
      ocorrencia('madrugada', { data: '2026-12-29', hora: '03:00', local: '2026-12-29' }),
      ocorrencia('turno-a-mao', { data: '2026-12-20', local: '2026-12-28' }),
      ocorrencia('outra-equipe', { equipe: 'Bravo' }),
      ocorrencia('vespera', { data: '2026-12-27', local: '2026-12-27' }),
      ocorrencia('antiga', { data: '2026-08-01', local: '2026-08-01' }),
    ],
    conferencias: [
      { id: 'c1', tipo: 'Inspeção Operacional', equipe: 'Delta', data_conferencia: '2026-12-29T04:00:00', data_proxima_inspecao: '2026-12-29', item_nome: 'Pista' },
      { id: 'c2', tipo: 'Solicitação', equipe: 'Delta', data_conferencia: '2026-07-01T04:00:00', data_proxima_inspecao: '2026-07-01', item_nome: 'Velha' },
    ],
  });
  const filtro = h.filtroDoPlantao('Delta', '2026-12-28');
  const plantao = (ocorrencias, conferencias) => h.movimentacoesDoPlantao({ ocorrencias, conferencias, equipe: 'Delta', dataPlantao: '2026-12-28' });
  const filtradas = await h.listarOcorrencias(filtro);
  const rapido = plantao(filtradas, await h.listarConferencias(filtro));
  assert.deepEqual(filtradas.map(o => o.id).sort(), ['madrugada', 'noite', 'turno-a-mao'], 'Outra equipe e outros dias não são baixados');
  assert.equal(rapido.length, 4);
  assert.deepEqual(rapido, plantao(await h.listarOcorrencias(), await h.listarConferencias()));
});

test('o plantão do dia lê um dia só, e o servidor aceita o filtro', async () => {
  const h = harness({ ...base(), ocorrencias_operacionais: [
    ocorrencia('hoje', { equipe: 'Alfa', hora: '10:00' }),
    ocorrencia('ontem', { equipe: 'Alfa', data: '2026-12-27', local: '2026-12-27' }),
    ocorrencia('amanha', { equipe: 'Alfa', data: '2026-12-29', local: '2026-12-29' }),
  ] });
  assert.deepEqual((await h.listarOcorrencias(h.filtroDoPlantao('Alfa', '2026-12-28'))).map(o => o.id), ['hoje']);
  await h.listarConferencias(h.filtroDoPlantao('Delta', '2026-12-28'));
  const params = [];
  buildPostgrestOrSql(h.pedidos.at(-1).body.or[0], params);
  assert.deepEqual(params, ['2026-12-28%', '2026-12-29%', '2026-12-28%']);
});

test('telas de lançamento da central não leem o cadastro dos bombeiros', () => {
  for (const tela of ['Inspecoes/Inspecoes', 'Inspecoes/Solicitacoes', 'RegistrosDiarios/LROOcorrencias']) {
    const codigo = fs.readFileSync(path.join(srcRoot, 'pages', `${tela}.tsx`), 'utf8');
    assert.match(codigo, /ehCentral \? \[\] : listarBombeirosSemFoto\(\)/, tela);
  }
});

test('registro mostra o nome da pessoa ou da central, nunca o login', () => {
  const h = harness(base());
  const bombeiros = [{ id: 'b1', cargo: 'BA-LR', nomeCompleto: 'Pessoa Um', nomeGuerra: 'Um' }];
  const usuarios = [
    { id: 'u1', username: 'login.um', name: 'Pessoa Um', personId: 'b1', personType: 'bombeiro' },
    { id: 'u2', username: 'login.central', name: 'Central Delta', personId: 'Delta', personType: 'equipe' },
  ];
  const registro = createdBy => ({ createdBy, createdAt: '2026-12-28T20:00:00Z' });
  const pessoas = h.montarPessoasAuditoria(bombeiros, usuarios);
  assert.match(h.resumoAuditoria(registro('login.um'), pessoas), /^Criado por BA-LR Um em/);
  assert.match(h.resumoAuditoria(registro('login.central'), pessoas), /^Criado por Central Delta em/);
  assert.match(h.resumoAuditoria(registro('login.central'), h.montarPessoasAuditoria([], usuarios)), /^Criado por Central Delta em/);
});

test('nenhuma tela monta o "Criado por" só com o cadastro (mostraria o login)', () => {
  const telas = fs.readdirSync(path.join(srcRoot, 'pages'), { recursive: true }).filter(a => a.endsWith('.tsx'));
  for (const tela of telas) assert.doesNotMatch(fs.readFileSync(path.join(srcRoot, 'pages', tela), 'utf8'), /resumoAuditoria\(\w+, bombeiros\)|auditoriaPessoas=\{bombeiros\}/, tela);
});
