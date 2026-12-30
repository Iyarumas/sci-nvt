import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

// Importar escala mensal de PDF: leitura pela posição do texto e conferência com o efetivo do mês.
// Nomes inventados; nenhum dado de produção é usado.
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
const { interpretarEscala } = carregar(path.join(src, 'utils/escalaPdfLeitura.ts'));
const { conferirEscala } = carregar(path.join(src, 'utils/escalaPdfConferencia.ts'));

// Titular do CRS (TITO) de férias; RUI cobre TITO; o ferista FABIO cobre RUI.
const RODIZIO = ['GINO', 'CLARA', 'SAUL', 'VITOR', 'FABIO', 'ARTUR', 'RUI', 'MILTON'];
const HORAS = ['19:00', '20:00', '21:00', '22:00', '23:00', '00:00', '01:30', '03:00', '04:30', '06:00', '07:00'];
const LOCAIS = [
  [['COZINHA / REFEITÓRIO'], 'ARTUR'], [['SALA DE COMUNICAÇÃO / ALOJ.', 'FEM. / WC FEM.'], 'CLARA'], [['VESTIÁRIO MASC. / WC VEST.', 'MASC.'], 'RUI'],
  [['CORREDORES / ACADEMIA'], 'VITOR'], [['GARAGEM'], 'MILTON'], [['AUDITÓRIO / SALA DE TV'], 'SAUL'], [['ALOJAMENTO MASCULINO / WC', 'ALOJ.'], 'GINO'],
  [["WC'S PISO TÉRREO / WC", 'AUDITÓRIO'], 'FABIO*'], [['SALA E WC LIDERANÇA'], 'CESAR'], [['LIXO'], 'LUCAS'], [['ABASTECIMENTO EPRA'], 'MILTON'], [['ABASTECIMENTO RTI'], 'RUI'],
];

function radioPadrao(dias) {
  return Object.fromEntries(dias.map((dia, i) => [dia, ['CLARA', ...RODIZIO.map((_, j) => RODIZIO[(j + i) % 8]), 'CLARA']]));
}
const IMPARES = Array.from({ length: 16 }, (_, i) => i * 2 + 1);

/** Desenha a escala como o PDF traz: textos soltos com posição. */
function pagina({ vagas = {}, ferias = true, radio = radioPadrao(IMPARES), locais = LOCAIS, titulo = 'Dezembro 2026 · Plantão das 19:00 às 07:00 (12x36)' } = {}) {
  const textos = [];
  const por = (texto, x, y, altura = 8) => { if (texto) textos.push({ texto, x, y, largura: texto.length * altura * 0.55, altura }); };
  por('ESCALA DE SERVIÇO — PLANTÃO NOTURNO', 40, 40, 16);
  por(titulo, 40, 60, 11);
  const viatura = (nome, x, linhas) => {
    por(nome, x, 90);
    linhas.forEach(([funcao, pessoa, cargo, nota], i) => {
      por(funcao, x, 110 + i * 40, 10);
      if (pessoa) { por(vagas[pessoa] ?? pessoa, x + 45, 108 + i * 40); por(`(${cargo})`, x + 45 + (vagas[pessoa] ?? pessoa).length * 4.4 + 2, 108 + i * 40); }
      por(nota, x + 45, 122 + i * 40, 10);
    });
  };
  viatura('VIATURA F2', 40, [['MC', 'ARTUR', 'MC'], ['CE', 'CESAR', 'CE'], ['BA', 'MILTON', 'BA']]);
  viatura('VIATURA F3', 260, [['MC', 'VITOR', 'MC'], ['BA 1', 'GINO', 'BA'], ['BA 2', 'CLARA', 'BA', 'também na central']]);
  viatura('VIATURA CRS', 480, [['MC', 'RUI', 'BA', ferias ? 'RUI cobre TITO (férias)' : ''], ['LR', 'LUCAS', 'LR'], ['RE 1', 'FABIO', 'ferista', 'no lugar de RUI'], ['RE 2', 'SAUL', 'BA']]);
  por('NOITES DE SERVIÇO', 40, 290, 12);
  por('CONSERVAÇÃO', 40, 340, 12);
  locais.forEach(([rotulo, nome], i) => {
    const x = 40 + (i % 5) * 140; const y = 360 + Math.floor(i / 5) * 45;
    rotulo.forEach((r, j) => por(r, x, y + j * 10));
    por(nome, x, y + rotulo.length * 10 + 2, 10);
  });
  if (ferias) por('* ferista: FABIO no lugar de TITO', 40, 500, 10);
  por('ESCALA DE RÁDIO', 40, 530, 16);
  por('OBSERVAÇÃO: a limpeza deve ser feita após as 06h00.', 320, 528, 10);
  const dias = Object.keys(radio).map(Number).sort((a, b) => a - b);
  for (let bloco = 0; bloco * 8 < dias.length; bloco++) {
    const topo = 570 + bloco * 150;
    por('Horário', 40, topo);
    const nesta = dias.slice(bloco * 8, bloco * 8 + 8);
    nesta.forEach((d, c) => { por(`${String(d).padStart(2, '0')}/12`, 120 + c * 75, topo); por('Ter', 145 + c * 75, topo); });
    HORAS.slice(0, -1).forEach((h, l) => {
      por(`${h}–${HORAS[l + 1]}`, 40, topo + 12 + l * 12);
      nesta.forEach((d, c) => { const n = radio[d][l]; por(n, 135 + c * 75 - n.length * 2.2, topo + 12 + l * 12); });
    });
  }
  return textos;
}

const gente = (nomeGuerra, cargo, equipe = 'Delta', extra = {}) => ({
  id: nomeGuerra.toLowerCase(), nome: `${nomeGuerra} Silva`, nomeCompleto: `${nomeGuerra} Silva`, nomeGuerra, cargo, equipe,
  cursoChefeEquipe: true, cursoCVE: true, cursoMotoristaCCI: true, cnhCategoria: 'D', cnhValidade: '2099-01-01', cveValidade: '2099-01-01', ...extra,
});
const cadastro = () => [
  gente('Cesar', 'BA-CE'), gente('Lucas', 'BA-LR'), gente('Tito', 'BA-MC'), gente('Artur', 'BA-MC'), gente('Vítor', 'BA-MC'),
  gente('Rui', 'BA-2'), gente('Saul', 'BA-2'), gente('Milton', 'BA-2'), gente('Gino', 'BA-2'), gente('Clara', 'BA-2'),
  gente('Fabio', 'BA-2', 'Ferista'), gente('Otto', 'BA-2', 'Bravo'),
];
const gozo = (dataInicio = '2026-12-01', dataFim = '2026-12-31') => [{ id: 'g', funcionarioId: 'tito', equipe: 'Delta', dataInicio, dataFim, substitutoId: '', status: 'Em Gozo' }];
const vigencia = (substituto, original, cargoExercido, motivo, dataInicio, dataFim, feriasId = 'g') => ({
  id: `${substituto}-${original}`, substitutoId: substituto, funcionarioOriginalId: original, funcionarioOriginalNome: original,
  cargoExercido, equipe: 'Delta', dataInicio, dataFim, motivo, ativa: true, feriasId, nivelCascata: 1,
});
const cobertura = (de = '2026-12-01', ate = '2026-12-31') => [vigencia('rui', 'tito', 'BA-MC', 'ferias', de, ate), vigencia('fabio', 'rui', 'BA-2', 'cascata', de, ate)];
const conferir = (opcoes = {}, sistema = {}) => conferirEscala({
  lida: interpretarEscala(pagina(opcoes)), bombeiros: cadastro(), feriasGozo: gozo(), vigencias: cobertura(), configId: 'nova', ...sistema,
});
const problemas = r => r.erros.map(e => `${e.area}|${e.onde || ''}|${e.problema}`);

test('lê viaturas, férias, conservação e rádio pela posição do texto', () => {
  const lida = interpretarEscala(pagina());
  assert.deepEqual([lida.mes, lida.ano, lida.horarioInicio], [12, 2026, '19:00']);
  assert.equal(Object.keys(lida.vagas).length, 10);
  assert.equal(lida.vagas['crs.Ba2-1'], 'FABIO');
  assert.deepEqual(lida.ferias, ['TITO']);
  assert.equal(lida.conservacao.length, 10);
  assert.equal(lida.responsabilidades.length, 2);
  assert.equal(lida.radio.length, 16);
  assert.deepEqual(lida.radio[1].horarios.map(h => h.nome), radioPadrao(IMPARES)[3]);
});

test('escala certa: reconhece a equipe e copia o rádio como veio', () => {
  const r = conferir();
  assert.deepEqual(problemas(r), []);
  assert.deepEqual(r.avisos, []);
  assert.equal(r.equipe, 'Delta');
  const { completa } = r;
  assert.equal(completa.paradas.length, 16);
  assert.equal(completa.config.paridade, 'impar');
  for (const p of completa.paradas) {
    assert.deepEqual(p.radio.map(s => s.pessoaNomeGuerra.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()), radioPadrao(IMPARES)[p.dia]);
    assert.deepEqual(p.radio.map(s => s.fixo), [true, ...Array(8).fill(false), true]);
  }
  assert.deepEqual(completa.paradas[0].veiculos.crs, { baMc: 'Rui', baLr: 'Lucas', ba2_1: 'Fabio', ba2_2: 'Saul' });
  assert.equal(completa.faxinaMensal.find(f => f.local === 'Lixo').pessoaNomeGuerra, 'Lucas');
  assert.equal(completa.responsabilidades[0].pessoaNomeGuerra, 'Milton');
});

test('férias na escala que não existem no sistema bloqueiam', () => {
  const r = conferir({}, { feriasGozo: [], vigencias: [] });
  assert.equal(r.completa, null);
  assert.ok(problemas(r).some(p => p.startsWith('Férias|Tito|Na escala, Tito está de férias')), problemas(r).join('\n'));
});

test('quem está de férias no sistema e trabalha na escala bloqueia', () => {
  const radio = radioPadrao(IMPARES);
  for (const d of IMPARES) radio[d] = radio[d].map(n => (n === 'RUI' ? 'TITO' : n === 'FABIO' ? 'RUI' : n));
  const r = conferir({ vagas: { RUI: 'TITO', FABIO: 'RUI' }, ferias: false, radio, locais: LOCAIS.map(([l, n]) => [l, n === 'RUI' ? 'TITO' : n === 'FABIO*' ? 'RUI' : n]) });
  assert.equal(r.completa, null);
  assert.ok(problemas(r).some(p => p.startsWith('Férias|CRS · BA-MC|Tito está na escala, mas no sistema está de férias')), problemas(r).join('\n'));
});

test('férias que acabam antes do fim do mês não bloqueiam: o titular volta nos últimos plantões', () => {
  const r = conferir({}, { feriasGozo: gozo('2026-12-01', '2026-12-30'), vigencias: cobertura('2026-12-01', '2026-12-30') });
  assert.deepEqual(problemas(r), []);
  assert.equal(r.avisos.filter(a => a.area === 'Férias').length, 2);
  const dia = d => r.completa.paradas.find(p => p.dia === d);
  assert.equal(dia(29).veiculos.crs.baMc, 'Rui');
  assert.deepEqual([dia(31).veiculos.crs.baMc, dia(31).veiculos.crs.ba2_1], ['Tito', 'Rui']);
  assert.ok(!dia(31).radio.some(s => s.pessoaNomeGuerra === 'Fabio'));
});

test('trocas e substituições temporárias não entram na conferência', () => {
  const r = conferir({}, { vigencias: [...cobertura(), vigencia('otto', 'saul', 'BA-2', 'substituicao', '2026-12-05', '2026-12-05', 's1')] });
  assert.deepEqual(problemas(r), []);
  assert.equal(r.completa.paradas.find(p => p.dia === 5).veiculos.crs.ba2_2, 'Saul');
});

test('rádio: vazio, de férias e horário da central bloqueiam; repetido no rodízio só avisa', () => {
  const radio = radioPadrao(IMPARES);
  radio[5][3] = '';
  radio[7][4] = 'TITO';
  radio[9][9] = 'GINO';
  const r = conferir({ radio });
  assert.equal(r.completa, null);
  assert.deepEqual(r.erros.map(e => [e.area, e.onde]), [['Rádio', '05/12 · 22:00–23:00'], ['Rádio', '07/12 · 23:00–00:00'], ['Rádio', '09/12 · 06:00–07:00']]);

  const repetido = radioPadrao(IMPARES);
  repetido[1][2] = 'GINO';
  const aviso = conferir({ radio: repetido });
  assert.ok(aviso.completa);
  assert.ok(aviso.avisos.some(a => a.onde.startsWith('01/12') && /já está no rodízio/.test(a.problema)));
});

test('dia que a equipe não trabalha e plantão faltando bloqueiam', () => {
  const r = conferir({ radio: radioPadrao([2, ...IMPARES.slice(1)]) });
  assert.ok(problemas(r).some(p => /02\/12, e a Delta não trabalha/.test(p)));
  assert.ok(problemas(r).some(p => /Falta a escala de rádio de 01\/12/.test(p)));
});

test('nome que não está no cadastro pede para escolher a pessoa, e aceita a escolha', () => {
  const pessoas = cadastro().map(b => (b.id === 'saul' ? { ...b, nomeGuerra: 'Saulo Lima' } : b));
  const antes = conferir({}, { bombeiros: pessoas });
  assert.deepEqual(antes.nomesSemPessoa, ['SAUL']);
  assert.equal(antes.erros.length, 1, problemas(antes).join('\n'));
  const depois = conferir({}, { bombeiros: pessoas, escolhidos: { SAUL: 'saul' } });
  assert.deepEqual(problemas(depois), []);
  assert.equal(depois.completa.paradas[0].veiculos.crs.ba2_2, 'Saulo Lima');
});

test('inativo na escala e função sem curso bloqueiam', () => {
  const inativo = conferir({}, { bombeiros: cadastro().map(b => (b.id === 'milton' ? { ...b, dataDesligamento: '2026-11-01' } : b)) });
  assert.ok(problemas(inativo).some(p => /MILTON está inativo/.test(p)));
  const semCurso = conferir({}, { bombeiros: cadastro().map(b => (b.id === 'artur' ? { ...b, cursoMotoristaCCI: false } : b)) });
  assert.ok(problemas(semCurso).some(p => p.startsWith('Funções|CCI F2 · BA-MC')));
});

test('PDF sem texto ou de outro modelo é recusado com explicação', () => {
  assert.throws(() => interpretarEscala([]), /imagem/);
  assert.throws(() => interpretarEscala([{ texto: 'Outro documento', x: 1, y: 1, largura: 50, altura: 8 }]), /Não reconheci/);
});
