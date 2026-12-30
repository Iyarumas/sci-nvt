import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

// Lista de presença do DDS e leitura da folha da empresa. Nomes inventados.
const src = path.resolve(import.meta.dirname, '..', 'src');
const modulos = new Map();
function carregar(arquivo) {
  if (modulos.has(arquivo)) return modulos.get(arquivo).exports;
  const module = { exports: {} };
  modulos.set(arquivo, module);
  const js = ts.transpileModule(fs.readFileSync(arquivo, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }, fileName: arquivo,
  }).outputText;
  new Function('exports', 'require', 'module', js)(module.exports, s => carregar(path.resolve(path.dirname(arquivo), `${s}.ts`)), module);
  return module.exports;
}
const { aproveitarDdsAnterior, mesDaFolha, montarListaDds, lerFolhaDds, FolhaDdsIlegivel, criarPessoaIncluida, pessoasParaSalvar, porNaLista } = carregar(path.join(src, 'utils/ddsLista.ts'));
const { LISTA_DDS, linhasAssinaturaDds, deslocamentoCabecalhoDds } = carregar(path.join(src, 'services/ddsPdfService.ts'));

const pessoa = (id, nomeCompleto, extra = {}) => ({ id, nomeCompleto, cargo: 'BA-2', equipe: 'Alfa', dataDesligamento: '', ...extra });
const montar = (dados = {}) => montarListaDds({ bombeiros: [], feriasGozo: [], afastamentos: [], vigencias: [], data: '2026-12-18', ...dados });
const afastamento = (funcionarioId, extra = {}) => ({ funcionarioId, tipo: 'Afastamento', status: 'Aprovada', motivo: 'INSS Indeterminado', dataInicio: '2026-01-01', dataFim: '9999-12-31', ...extra });

test('entra todo o efetivo ativo em ordem alfabética, sem desligado nem central', () => {
  const lista = montar({ bombeiros: [
    pessoa('1', 'Zeca Prado'), pessoa('2', 'Álvaro Reis'), pessoa('3', 'Bento Luz', { cargo: 'GS' }),
    pessoa('4', 'Caio Sá', { dataDesligamento: '2026-11-01' }), pessoa('5', 'Dora Nunes', { cargo: 'OC' }),
  ] });
  assert.deepEqual(lista.map(p => [p.nome, p.cargo]), [['Álvaro Reis', 'BA-2'], ['Bento Luz', 'BA-GS'], ['Zeca Prado', 'BA-2']]);
});

test('férias, INSS e outro afastamento valem só no período e só se aprovados', () => {
  const lista = montar({
    bombeiros: ['1', '2', '3', '4', '5', '6', '7'].map(id => pessoa(id, `Pessoa ${id}`)),
    feriasGozo: [
      { funcionarioId: '1', dataInicio: '2026-12-01', dataFim: '2026-12-18' },
      { funcionarioId: '2', dataInicio: '2026-11-01', dataFim: '2026-12-17' },
      { funcionarioId: '3', dataInicio: '2026-12-28', dataFim: '2027-01-10' },
    ],
    afastamentos: [
      afastamento('4'), afastamento('5', { motivo: 'Atestado Medico', dataFim: '2026-12-20' }),
      afastamento('6', { status: 'Pendente' }), afastamento('7', { tipo: 'Extra' }),
    ],
  });
  assert.deepEqual(lista.map(p => p.situacao), ['ferias', 'assina', 'assina', 'inss', 'afastado', 'assina', 'assina']);
  assert.equal(lista[2].detalhe, 'Férias a partir de 28/12/2026');
  assert.equal(lista[3].detalhe, 'INSS sem data de volta');
});

test('substituto sai com o cargo exercido e asterisco', () => {
  const vigencia = extra => ({ ativa: true, substitutoId: '1', funcionarioOriginalId: '9', cargoExercido: 'BA-MC', dataInicio: '2026-12-01', dataFim: '2026-12-30', ...extra });
  const cargo = v => montar({ bombeiros: [pessoa('1', 'Rui Melo')], vigencias: [v] })[0].cargo;
  assert.equal(cargo(vigencia()), 'BA-MC*');
  assert.equal(cargo(vigencia({ cargoExercido: 'BA-2' })), 'BA-2');
  assert.equal(cargo(vigencia({ dataFim: '2026-12-10' })), 'BA-2');
  assert.equal(cargo(vigencia({ funcionarioOriginalId: '1' })), 'BA-2');
});

test('próximo DDS aproveita o que foi marcado à mão, mas férias e INSS são sempre os do sistema', () => {
  const lista = montar({
    bombeiros: ['1', '2', '3', '4', '5'].map(id => pessoa(id, `Pessoa ${id}`)),
    feriasGozo: [{ funcionarioId: '4', dataInicio: '2026-12-10', dataFim: '2027-01-08' }],
  });
  const antes = (id, situacao, manual) => ({ id, situacao, manual });
  const anterior = { retiradas: ['5'], pessoas: [
    antes('1', 'ferias', true), // marcada à mão: repete
    antes('2', 'ferias', false), // veio do sistema e já voltou: assina
    antes('4', 'assina', true), // agora está de férias no sistema
  ] };
  const nova = aproveitarDdsAnterior(lista, anterior);
  assert.deepEqual(nova.map(p => [p.id, p.situacao, !!p.repetida]), [['1', 'ferias', true], ['2', 'assina', false], ['3', 'assina', false], ['4', 'ferias', false]]);
  assert.equal(aproveitarDdsAnterior(lista, undefined), lista);
});

test('quem não está no efetivo entra em ordem, fica guardado e volta no próximo DDS', () => {
  const lista = montar({ bombeiros: [pessoa('1', 'Bento Luz'), pessoa('2', 'Zeca Prado')] });
  const dados = { nome: '  Lia   Côrtes ', cargo: 'apoc', situacao: 'assina', email: 'lia@exemplo.com' };
  const nova = criarPessoaIncluida(dados, lista, lista);
  const com = porNaLista(lista, nova);
  assert.deepEqual(com.map(p => p.nome), ['Bento Luz', 'Lia Côrtes', 'Zeca Prado']);
  assert.equal(nova.cargo, 'APOC');

  const salvas = pessoasParaSalvar(com.map(p => (p.id === '1' ? { ...p, situacao: 'ferias' } : p)), lista);
  assert.deepEqual(salvas.map(p => [p.manual, p.email]), [[true, undefined], [true, 'lia@exemplo.com'], [false, undefined]]);
  const seguinte = aproveitarDdsAnterior(lista, { pessoas: salvas, retiradas: [] });
  assert.deepEqual(seguinte.map(p => [p.nome, p.situacao, !!p.repetida, p.email]), [
    ['Bento Luz', 'ferias', true, undefined], ['Lia Côrtes', 'assina', true, 'lia@exemplo.com'], ['Zeca Prado', 'assina', false, undefined]]);
  // Entrou no efetivo: vale o cadastro, sem aparecer duas vezes.
  const cadastrada = montar({ bombeiros: [pessoa('9', 'Lia Cortes')] });
  assert.deepEqual(aproveitarDdsAnterior(cadastrada, { pessoas: salvas, retiradas: [] }).map(p => p.id), ['9']);
});

test('não inclui nome repetido, incompleto nem sem e-mail quando assina', () => {
  const lista = montar({ bombeiros: [pessoa('1', 'Bento Luz')] });
  const tentar = (extra, dentro = lista) => criarPessoaIncluida({ nome: 'Lia Côrtes', cargo: 'BA-2', situacao: 'assina', email: 'lia@exemplo.com', ...extra }, lista, dentro);
  assert.match(tentar({ nome: 'BENTO  luz' }), /já está na lista/);
  assert.match(tentar({ nome: 'Bento Luz' }, []), /está no efetivo/);
  for (const extra of [{ nome: 'Lia' }, { nome: 'Lia 2' }, { cargo: ' ' }, { email: '' }, { email: 'lia@' }, { email: 'lia+1@exemplo.com' }]) {
    assert.equal(typeof tentar(extra), 'string', JSON.stringify(extra));
  }
  assert.equal(tentar({ situacao: 'ferias', email: '' }).situacao, 'ferias');
});

test('cada um assina na linha dele, na página certa', () => {
  const pessoas = Array.from({ length: 18 }, (_, i) => ({ id: String(i), situacao: i === 1 ? 'ferias' : 'assina' }));
  const linhas = linhasAssinaturaDds(3, pessoas);
  const primeira = LISTA_DDS.topo + LISTA_DDS.alturaTitulo;
  assert.equal(linhas.length, 17);
  assert.deepEqual(linhas[0], { id: '0', pagina: 4, topo: primeira });
  assert.deepEqual(linhas[1], { id: '2', pagina: 4, topo: primeira + 2 * LISTA_DDS.alturaLinha });
  assert.deepEqual(linhas[15], { id: '16', pagina: 5, topo: primeira });
  // O servidor usa as mesmas colunas.
  const servidor = fs.readFileSync(path.resolve(src, '../../backend/src/autentique/posicoes-dds.ts'), 'utf8');
  assert.match(servidor, new RegExp(`COLUNA_DATA = ${LISTA_DDS.colunas[3]};`));
  assert.match(servidor, new RegExp(`COLUNA_ASSINATURA = ${LISTA_DDS.colunas[4]};`));
  assert.match(servidor, new RegExp(`ALTURA_LINHA = ${LISTA_DDS.alturaLinha};`));
});

test('só mexe nas bordas do cabeçalho quando a folha é o modelo da empresa', () => {
  assert.deepEqual(deslocamentoCabecalhoDds({ x: 537.5, y: 63.5, largura: 31.2 }), { x: 0, y: 0 });
  assert.deepEqual(deslocamentoCabecalhoDds({ x: 540.5, y: 61.5, largura: 31 }), { x: 3, y: -2 });
  assert.equal(deslocamentoCabecalhoDds({ x: 500, y: 63.5, largura: 31.2 }), null);
  assert.equal(deslocamentoCabecalhoDds({ x: 537.5, y: 63.5, largura: 40 }), null);
});

test('reconhece o mês escrito na folha', () => {
  assert.deepEqual(mesDaFolha('DEZEMBRO 2026'), { mes: 12, ano: 2026 });
  assert.deepEqual(mesDaFolha('Março de 2027'), { mes: 3, ano: 2027 });
  assert.deepEqual(mesDaFolha('18/11/2026'), { mes: 11, ano: 2026 });
  assert.equal(mesDaFolha(''), null);
});

const t = (texto, x, y, pagina = 1) => ({ texto, x, y, pagina, largura: 30, altura: 9 });
const folha = [
  t('PÁGINA', 537, 63), t('1 de 5', 540, 77), t('ASSUNTO:', 52, 105), t('TEMA DO MÊS |', 52, 125), t('SEGURANÇA', 160, 125),
  t('CONTRATO:', 52, 141), t('DATA:', 470, 141), t('CONTRATO X', 192, 160), t('DEZEMBRO 2026', 470, 160), t('CONTEÚDO:', 52, 176),
];

test('lê assunto e data e descarta a lista que já vier na folha', () => {
  const lida = lerFolhaDds([...folha, t('texto', 52, 900, 2), t('NOME LEGÍVEL', 112, 1800, 3), t('fim', 52, 2700, 4)]);
  assert.equal(lida.assunto, 'TEMA DO MÊS | SEGURANÇA');
  assert.equal(lida.data, 'DEZEMBRO 2026');
  assert.equal(lida.paginas, 2);
  assert.equal(lerFolhaDds(folha).paginas, 1);
});

test('recusa PDF que não é a folha do DDS', () => {
  assert.throws(() => lerFolhaDds([t('Outro documento', 10, 10)]), FolhaDdsIlegivel);
  assert.throws(() => lerFolhaDds([]), FolhaDdsIlegivel);
});
