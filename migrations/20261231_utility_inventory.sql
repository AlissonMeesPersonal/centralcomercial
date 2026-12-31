-- Inventário 26Fit: abas AGUA DEZEMBRO 2026 e LUZ DEZEMBRO 2026
-- da planilha Leituras luz e água(1).xlsx. 59 unidades, 71 água, 67 energia.
-- Não importa leituras, tarifas, documentos ou históricos. Não altera medidores existentes.
-- Identificações repetidas na planilha representam medidores distintos (Farroupilha água
-- confirmada nas competências anteriores). Lajeado: dois de água, um de energia em dezembro.
-- Unidades ausentes da competência não são cadastradas.
WITH inventory(unit_id,water,electricity) AS (
  VALUES
    ('site-26fit-alegrete', 2, 2),
    ('site-26fit-alvorada', 1, 1),
    ('site-26fit-alvorada-getulio-vargas', 1, 1),
    ('site-26fit-assis-brasil', 1, 1),
    ('site-26fit-bage', 1, 1),
    ('site-26fit-bento-gonalves', 1, 1),
    ('site-26fit-blumenau', 1, 1),
    ('site-26fit-cachoeira-do-sul', 1, 1),
    ('site-26fit-cachoeirinha', 1, 1),
    ('site-26fit-campo-bom', 1, 1),
    ('site-26fit-canoas-marechal-rondon', 1, 1),
    ('site-26fit-canoas-mathias-velho', 1, 1),
    ('site-26fit-carazinho', 1, 1),
    ('site-26fit-carlos-barbosa', 1, 1),
    ('site-26fit-cascavel-irani', 1, 1),
    ('site-26fit-cascavel-jl', 1, 1),
    ('site-26fit-caxias-do-sul', 1, 1),
    ('site-26fit-erechim', 1, 1),
    ('site-26fit-estancia-velha', 1, 1),
    ('site-26fit-esteio', 1, 1),
    ('site-26fit-farroupilha', 2, 1),
    ('site-26fit-gravatai-dorival-candido', 2, 1),
    ('site-26fit-gravatai-salgado-filho', 2, 1),
    ('site-26fit-guaiba', 1, 1),
    ('site-26fit-guapore', 1, 1),
    ('site-26fit-joacaba', 2, 2),
    ('site-26fit-lajeado', 2, 1),
    ('site-26fit-nova-prata', 1, 1),
    ('site-26fit-novo-hamburgo-pedro-adams', 1, 1),
    ('site-26fit-novo-hamburgo-rio-branco', 1, 1),
    ('site-26fit-osorio', 1, 1),
    ('site-26fit-passo-fundo-av-brasil-leste', 1, 1),
    ('site-26fit-passo-fundo-brasil-oeste', 2, 2),
    ('site-26fit-passo-fundo-presidente', 2, 2),
    ('site-26fit-pelotas', 1, 1),
    ('site-26fit-pelotas-2', 2, 2),
    ('site-26fit-pelotas-ferreira-viana', 1, 1),
    ('site-26fit-porto-alegre-campos-velho', 1, 1),
    ('site-26fit-porto-alegre-ipiranga', 2, 2),
    ('site-26fit-porto-alegre-juca-batista', 2, 2),
    ('site-26fit-porto-alegre-otto-niemeyer', 1, 1),
    ('site-26fit-porto-alegre-restinga', 1, 1),
    ('site-26fit-porto-alegre-vicente-fontoura', 1, 1),
    ('site-26fit-portoalegre-medianeira', 1, 1),
    ('site-26fit-rio-grande', 1, 1),
    ('site-26fit-santa-cruz-do-sul', 1, 1),
    ('site-26fit-santa-maria', 1, 1),
    ('site-26fit-santo-angelo', 1, 1),
    ('site-26fit-sao-gabriel', 1, 1),
    ('site-26fit-sao-leopoldo', 1, 1),
    ('site-26fit-sao-leopoldo-imperatriz', 1, 1),
    ('site-26fit-sapiranga', 1, 1),
    ('site-26fit-sapucaia-do-sul', 1, 1),
    ('site-26fit-serafina-corra', 1, 1),
    ('site-26fit-taquara', 2, 2),
    ('site-26fit-tramandai', 1, 1),
    ('site-26fit-venancio-aires', 1, 1),
    ('site-26fit-vera-cruz', 1, 1),
    ('site-26fit-videira', 1, 1)
), expected AS (
  SELECT unit_id,'water'::text AS kind,water AS quantity FROM inventory
  UNION ALL
  SELECT unit_id,'electricity'::text,electricity FROM inventory
), known AS (
  SELECT id FROM cc_unit_seed WHERE payload->>'name' IS NOT NULL
  UNION SELECT id FROM cc_unit_records WHERE payload->>'name' IS NOT NULL
), missing AS (
  SELECT e.unit_id,e.kind,e.quantity,gs.number,'Medidor '||gs.number AS label,
    row_number() OVER(PARTITION BY e.unit_id,e.kind ORDER BY gs.number) AS missing_rank,
    (SELECT count(*) FROM cc_rh_utility_meters m WHERE m.unit_id=e.unit_id AND m.kind=e.kind) AS existing_count
  FROM expected e CROSS JOIN LATERAL generate_series(1,e.quantity) gs(number)
  WHERE NOT EXISTS (SELECT 1 FROM cc_rh_utility_meters m
    WHERE m.unit_id=e.unit_id AND m.kind=e.kind AND m.label='Medidor '||gs.number)
  AND EXISTS (SELECT 1 FROM known k WHERE k.id=e.unit_id)
)
INSERT INTO cc_rh_utility_meters(unit_id,kind,label,created_by)
SELECT unit_id,kind,label,'system:utility-inventory-2026-12'
FROM missing WHERE missing_rank <= quantity-existing_count
ON CONFLICT(unit_id,kind,label) DO NOTHING
RETURNING unit_id,kind,label;
