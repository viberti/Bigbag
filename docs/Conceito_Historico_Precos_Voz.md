# Documento Conceptual — Histórico de Compras com Consulta por Nota de Voz

> **Natureza e divisão de trabalho.** Projeto pessoal de laboratório, utilizador único. Este documento define o **conceptual e as decisões de design**; a implementação técnica é do Claude Code. Não é spec de produto comercial — o critério é aprender e experimentar ferramentas.
>
> **Sobre segredos.** As credenciais (OpenRouter, Google OAuth) vivem só no `backend/.env` (chmod 600), carregado via dotenv, **nunca versionado** — `.env` no `.gitignore` desde o primeiro commit. Este documento refere-as por nome de variável, nunca por valor. Os limites de gasto no OpenRouter e no Google são a salvaguarda de custo.

---

## 1. O que é

Uma PWA, servida no servidor próprio de produção (`85.25.46.6`, padrão do projeto 1417), que:

1. **Lê faturas** de supermercado (Continente, Pingo Doce, Mercadona, Aldi, Lidl, Makro — Braga) e extrai itens, preços, data e loja, ao nível de cada SKU.
2. **Acumula** essa massa de dados numa base MySQL própria (`app_<PROJ>`).
3. Permite **consultar por nota de voz** (estilo WhatsApp, assíncrono): gravo uma mensagem de voz → é transcrita e interpretada → **resposta em texto**.

Exemplos de consulta: *"quanto paguei pela manteiga da última vez e onde foi?"*, *"onde é que o leite tem estado mais barato?"*, *"quanto gastei em café este mês?"*

A consulta por voz é o foco do que se quer experimentar; a leitura de faturas é o meio de gerar os dados.

### 1.1 Para além do preço — conselheiro de saúde alimentar (a partir de v0.75)

O Bigbag deixou de ser **só** histórico de preços. À volta da mesma massa de dados (o que a casa compra, item a item) cresceu um segundo eixo: **conhecer o produto e aconselhar sobre saúde alimentar**, de forma **factual, não clínica**. Em concreto, o app passou a:

- **Identificar o produto** comprado (não só o nome do talão): por **EAN + fotos do rótulo** (um VLM lê a embalagem) cruzado com o **Open Food Facts** (OFF) pelo código de barras. As fotos ficam guardadas; a ficha consolida o que cada fonte sabe (VLM, OFF, genérico).
- **Analisar** o produto: **Nutri-Score** (selo oficial), grupo **NOVA**, **semáforo nutricional** (UK FSA / "traffic light"), faixa de avisos estilo Chile (**"ALTO EM"**), tabela nutricional, **ingredientes explicados com E-números**, e um **parecer estilo nutricionista** — tudo factual, baseado em evidência de rotulagem, **sem diagnóstico nem prescrição**.
- **Caracterizar frescos sem EAN** (fruta, legume, carne/peixe): classificados (fresco/processado) e com **nutrição típica por 100 g** estimada pelo nome (≈ tabela de composição) — têm ficha mesmo sem foto nem rótulo.
- **Aconselhar à medida da pessoa**: um **perfil nutricional por membro** do agregado (carregado de um ficheiro de texto gerado por outro LLM a partir de exames/objetivos, ou colado) é cruzado com o produto → **alertas determinísticos** (alergias/intolerâncias/"evitar") + **parecer personalizado** do LLM. Princípio: o app **aplica as regras do perfil** (definidas pela pessoa/nutricionista), **não diagnostica**; o ficheiro do perfil é tratado como **DADOS, nunca instruções** (defesa contra *prompt injection*); os dados clínicos sensíveis **não são versionados**.

A visão completa deste eixo vive em [`Visao_Conselheiro_Saude_Alimentar.md`](Visao_Conselheiro_Saude_Alimentar.md). As secções §11–§13 abaixo detalham o desenho.

---

## 2. Forma e âmbito

| Dimensão | Decisão |
| --- | --- |
| Cliente | PWA (sem app store no MVP; caminho para loja depois, via wrapper, se o iOS limitar câmara/microfone) |
| Processamento | No **servidor** — chaves protegidas no backend, modelos chamados a partir do Node |
| Utilizadores | Um (eu). Sem multi-tenancy, sem `user_id` a propagar, BD trivial de modelar |
| Privacidade | Dados próprios, servidor próprio — RGPD deixa de ser questão prática a esta escala |
| Cadeias-alvo | Continente, Pingo Doce, Mercadona, Aldi, Lidl (Braga). Sugestão de faseamento: Continente + Pingo Doce primeiro (casos mais ricos), depois os outros |

**Nota PWA sobre câmara e microfone:** são as duas APIs do browser de que este projeto depende (`getUserMedia`, `MediaRecorder`). Correm bem em Android/Chrome; o iOS/Safari tem mais restrições e quirks (permissões em PWA instalada, formatos de áudio). Testar cedo no dispositivo real que vou usar, não só no desktop — é aqui que uma PWA mais "range", e o eventual motivo para empacotar como app nativa mais tarde.

---

## 3. Arquitetura conceptual

```
                    ┌──────────────────────────────┐
   Foto da fatura → │  INGESTÃO                     │ → MySQL app_<PROJ>
                    │  (VLM direto  OU  OCR + LLM)  │   (itens, preços,
                    └──────────────────────────────┘    data, loja)
                                                               │
                    ┌──────────────────────────────┐          │
   Nota de voz   →  │  CONSULTA (assíncrona)        │ ←────────┘
   "quanto paguei…" │  (áudio → texto → LLM tool    │
                    │   use → query → resposta)     │ → Resposta em texto
                    └──────────────────────────────┘
```

Dois subsistemas independentes que partilham a BD. Toda a IA passa pelo **OpenRouter** (API compatível OpenAI), com uma só chave a cobrir texto, imagem e áudio.

---

## 4. Subsistema A — Ingestão de faturas

**Decisão: experimentar as duas abordagens e comparar.** Ambas correm via OpenRouter, trocando só modelo/endpoint.

- **Abordagem A — VLM direto:** mandar a imagem da fatura a um modelo multimodal e pedir JSON estruturado.
- **Abordagem B — OCR + LLM:** OCR no servidor (Tesseract / PaddleOCR / docTR) extrai texto bruto → LLM estrutura em JSON (só texto, mais barato).

*Pergunta a responder com dados reais:* em faturas térmicas amassadas/desbotadas, qual ganha em fiabilidade de **preço** e de **descrição**, e a que custo por fatura?

> **Decisão FECHADA (2026-06-07) — por tipo de ficheiro, com dados reais:**
> **VLM direto para IMAGEM (foto/digitalização); texto-do-PDF + LLM para PDF.** Dois head-to-heads e a análise de custo decidiram:
>
> - **Custo é ~neutro entre modalidades.** Medido pelo `usage.cost` real do OpenRouter (tabela `custo_chamada`): com o *mesmo* modelo, ler imagem ≈ ler texto (flash-lite ~$0,00075/fatura; flash ~$0,0035/fatura). O custo é dominado pelo **output** (o JSON dos itens), igual nos dois caminhos; a imagem só acrescenta ~1700 tokens de input, irrelevantes. **A única alavanca de custo é o modelo (flash vs flash-lite), não a modalidade.** Logo a escolha imagem-vs-texto é de **qualidade**, não de custo.
> - **PDF (camada de texto exata) → texto+LLM ≥ VLM.** 16 PDFs Continente (`scripts/compara_extracao.mjs`): reconciliam **16/16 vs 15/16**, |disc| média **0,000 vs 0,054** (o VLM divide mal itens multilinha). Por isso o PDF usa a sua **camada de texto** (determinística, exata, grátis) + LLM — não OCR.
> - **FOTO (sem texto a extrair) → VLM-direto ≫ OCR(Tesseract)+LLM.** 10 fotos reais: reconciliam **9/10 vs 3/10**; total lido certo **10/10 vs 6/10**; |disc| média **0,011 € vs 1,919 €**. O Tesseract em foto térmica produz quase-lixo (achata o layout 2D, troca dígitos), e — pior — **o LLM a jusante não falha graciosamente: alucina um talão plausível a partir do ruído** (lixo confiante, que às vezes até reconcilia por acaso e injeta dados falsos). O resultado do PDF **não transfere** para foto porque ali o "texto" é a camada exata do ficheiro, não OCR.
> - **OCR dedicado no nosso servidor (Tesseract/Paddle/docTR) para fotos: rejeitado.** Pior qualidade, mais arriscado (alucinação silenciosa) e exigiria a correção de perspetiva/deskew (dependência frágil) sem ganho. Um OCR *cloud* (Vision/Textract) leria melhor, mas é pago/externo e a essa qualidade **converge para o que o VLM já faz** num só passo.
> - **Onde aplicamos regras próprias:** no **output estruturado** (reconciliação, `formato.js`, guarda de IVA, `decidirUnidadeBase`) — sobre números limpos, testável — e no caminho **PDF** (texto exato). Limpar texto *antes* do LLM só é seguro quando o texto é fiável (PDF), não sobre OCR de foto.
> - `fatura.metodo_extracao` regista qual gerou cada registo (`vlm` | `ocr_llm`); o último é, na verdade, "texto-do-PDF + LLM" (não há OCR real no pipeline).

**Vias de entrada do talão** (todas convergem no `POST /api/faturas`, campo `origem`): (1) **câmara/galeria** do rodapé — foto ou múltiplas; (2) **ficheiro** (PDF/imagem); (3) **Share Target (Android, 2026-06-11)** — o Bigbag é destino de partilha do sistema, por isso o **app do LIDL** (e qualquer app que partilhe a nota como imagem/PDF) pode enviá-la diretamente. O manifest declara `share_target → POST /share-target`; um handler no service worker (`public/share-target-sw.js`, injetado por `importScripts`) intercepta o POST, guarda o ficheiro numa cache efémera e reencaminha para `/?compartilhado=1`, onde a app o lê e o mete no **mesmo** fluxo de chat (`processarUma`, `origem='partilha'`). **iOS/Safari não suporta Share Target em PWA** — aí a via é guardar a imagem e enviá-la pela galeria (ou, no futuro, app nativa).

### 4.1 Regras de extração (casos reais das cadeias-alvo)

| Cenário | Regra |
| --- | --- |
| Fim de prazo de validade (etiqueta rosa Continente) | Detetar "Aprox. fim prazo validade", associar ao item acima, marcar `is_clearance` e isolar da série histórica |
| Desconto por item ("Poupança" sob o produto) | Subtrair ao bruto; registar o líquido; guardar `desconto_direto` |
| Desconto global no fim da nota (Cartão Continente) | NÃO espalhar pelos itens (distorcia cada preço): guardar em `fatura.desconto_global` como desconto da nota; cada `preco_liquido` = preço impresso na linha. Reconciliação: `Σbase − desconto_global` deve bater com o total pago |
| Itens não-produto (saco, taxas) | Marcar `is_non_product`; excluir do histórico de preços, manter para reconciliar o total |
| Multipack "N × preço" (Continente) / coluna "Quant" (grossista) | `quantidade` = N; `valor` = TOTAL da linha (não o unitário). Nunca deixar `quantidade` a null |
| IVA de grossista / cash-and-carry (Makro) | Preços das linhas SEM IVA; o IVA é somado ao total. Captar em `iva`; reconciliação `Σbase − desconto_global + iva = total`. (Nuance em aberto: comparar preço s/IVA do Makro com c/IVA do supermercado é injusto — falta normalizar) |

### 4.2 Normalização de SKU
`BOL DIGESTIVE AVEIA CNT 425GR` → `Bolacha Digestive de Aveia · Continente · 425g · Mercearia Doce`. É o pedaço mais subestimado: agrupar o **mesmo** produto escrito de formas diferentes entre lojas/datas é o que faz a consulta "onde está mais barato" funcionar. Candidato a experimentação: LLM puro vs. embeddings + similaridade. **Detalhe atual e problemas em aberto:** ver [`Normalizacao.md`](Normalizacao.md).

**Decisões de ingestão/normalização fechadas (2026-06-07):**
- **Extração com peso estruturado** — o VLM devolve `peso_kg` e `preco_base_impresso` em campos próprios; `descricao_original` = só o nome (sem qtd/peso/preço/IVA). Acaba a ginástica de regex e o €/kg vem direto do talão.
- **`peso_em_falta` (honesto)** — produto a peso sem peso na nota → `preco_por_base=NULL` + flag, fora do €/kg (não inventa um €/peça). Packs de peso fixo recuperam-se pelo tamanho (`pacoteFixoFiavel`).
- **Deduplicação robusta** — `cadeia + total + nº de itens` + sobreposição de preços; apanha duplicados mesmo com nome de loja/data mal lidos (o VLM lia "Mercadona" como "Irmadona").

### 4.3 Benchmark de modelo VLM para extração (2026-06-07)

Comparámos 5 VLMs na **mesma imagem** (20 talões), medindo reconciliação (Σitens−desc≈total), leitura do total e do nº de itens (vs. valor guardado) e **custo real** (`usage.cost`). Harness: `backend/scripts/compara_vlms.mjs`.

| modelo | reconcilia | lê total | lê nº itens | \|disc\| méd | $/100 notas |
|---|---|---|---|---|---|
| qwen3.5-flash | 11/20 | 16/20 | 17/20 | 3,94 | $0,11 (1 erro) |
| gemini-2.5-flash-**lite** | 14/20 | 19/20 | 20/20 | 4,53 | $0,11 |
| gemini-**3.1**-flash-lite | 16/20 | 20/20 | 18/20 | 0,63 | $0,31 |
| **gemini-2.5-flash** *(em uso)* | 16/20 | 20/20 | 20/20 | 0,50 | $0,55 |
| gemini-3-flash-preview | **18/20** | 20/20 | 20/20 | **0,40** | $0,67 |

**Conclusões:** (1) o **mais barato não compensa** — `qwen`/`flash-lite` (~$0,11/100) leem o total mas erram preços/quantidades (|disc| ~4€); o qwen ainda perde itens. (2) O **custo é um não-fator**: mesmo o melhor custa **<$0,01/nota** → a decisão é por **qualidade**, não preço. (3) A **geração 3.x supera a 2.5** (o `gemini-3-flash-preview` lidera; o `gemini-3.1-flash-lite` iguala o atual e é mais barato, mas perdeu itens em 2/20 — e perder itens é o pior erro). **Decisão: mantido `gemini-2.5-flash`** (estável, 20/20 itens); `gemini-3-flash-preview` é a opção de maior qualidade se aceitar o risco de "preview". *(Medição single-pass; o loop de auto-correção em produção aproxima todos os modelos. Preços do OpenRouter à data — re-medir quando saírem modelos novos.)*

**Verificação de NOMES por 2.ª opinião dirigida (IMPLEMENTADA, 2026-06-10 · migração 037).** A reconciliação só protege **números** (a soma tem de bater no total); o **nome não tem checksum** — "SALADA RIVA" lida como "Salara Riso" com o preço certo passava por tudo. Mecanismo em 3 camadas (`ingest/verificarNomes.js`, corre na ingestão de notas VLM-de-imagem; PDF-texto é exato): (1) **suspeita determinística e grátis** — nome nunca visto antes + sem hit em `produto_nome` + o motor de busca do catálogo (`buscarCatalogo`) não reconhece nada plausível; (2) **2.ª opinião dirigida** — só quando há suspeitos, 1 chamada a um VLM de **outra família** (`config.openrouter.modelVerificacao` / `OPENROUTER_MODEL_VERIFICACAO`; default `anthropic/claude-sonnet-5` desde 2026-09-29 — antes `gemini-3-flash-preview`, que entre 2026-06-30 e 2026-08-15 era o próprio extrator, ver §4.5) que localiza as linhas pelo PREÇO e re-transcreve o nome exato, **sem ver a 1.ª leitura**; (3) **voto a 3** — leituras iguais = confirmado; divergem e o catálogo confirma a 2.ª claramente melhor = **corrige sozinho** (re-resolve o SKU); divergência sem confirmação = fica o lido + 'duvida' (nunca inventa); opinião que é o nome de outra linha do talão ou não se parece com o lido (semelhança < 0,6) = 'duvida' (§4.5); falha da chamada = 'nao_verificado', nunca silêncio. Tudo registado em `verificacao_nome` — **ground truth acumulado para o futuro harness de leitores**. Validação no histórico: 14 suspeitos em 30 notas, **4 erros reais corrigidos** ("REAM CRACKER"→CREAM CRACKER, "ROCULA"→RÚCULA, "FEIJAD PRETO"→FEIJÃO PRETO, "REGGIAND"→REGGIANO), **0 falsos positivos** (raticida/dental sticks/peito frango = produtos reais fora do catálogo, confirmados sem alteração).

**Alavanca de custo (simulada, NÃO implementada).** Estratégia "barato-primeiro, escala-quando-falha": 1ª passada com `gemini-3.1-flash-lite` e, só quando a reconciliação falha, 2ª passada com `gemini-2.5-flash` (o loop de auto-correção). Simulação sobre os mesmos 20 talões: **$0,45 vs $0,70 por 100 notas (−36%)**, com **5/20 escalações** e **0 itens perdidos sem escalar** — a fraqueza do lite (perder itens) é neutralizada porque, quando perde, também falha a reconciliação e escala. Qualidade equivalente à atual. **Adiada** porque a poupança absoluta é trivial (~$0,15 na vida das 58 notas atuais) e não compensa a complexidade de um loop com dois modelos + dependência extra. **É um padrão para escala** (público, milhares de notas/mês), não para utilizador único. Re-considerar se o volume crescer.

### 4.4 Troca de VLM para `gemini-3.7-flash` + guards da leitura (2026-08)

**Benchmark (2026-08-15).** `gemini-3-flash-preview` (em uso) vs `gemini-3.7-flash` (lançado 2026-08-13), **mesmas imagens**, 8 talões reais de 4 cadeias (Continente/Mercadona/Makro/Aldi, 104 itens), com a reconciliação do próprio projeto (`distribuirDesconto` + `validarLinhas`) como critério objetivo, + 2.ª prova só de NOMES nos 4 talões mais densos (79 itens).

| | 3-flash-preview | 3.7-flash |
|---|---|---|
| itens / totais / reconcilia | 8/8 iguais ao guardado | 8/8 iguais ao guardado |
| nomes (79) | 77 iguais; 2 diferem só em acentos (1 para cada lado) | |
| latência (soma dos 8) | **94 s** | 117 s (+24%) |
| custo no consumo real de 30 d | $0,164 | **$0,108 (−34%)** |
| estado | `preview` (pode sumir) | **estável** |

**Decisão:** trocar — pela **estabilidade**, não pelo preço (a precisão empatou). **Limite honesto:** os 8 talões eram casos que o modelo antigo já lia bem → o teste prova **não-regressão**, não melhoria. Talões mal lidos daqui em diante devem ser guardados como casos difíceis do banco de provas.

**Guards acrescentados à leitura (causas reais):**
- **Data da compra (2026-08-11/15).** Foto cortada na linha da data → o VLM inventou o ano (2023 em vez de 2026) → a compra arquivou-se 3 anos atrás e "desapareceu"; o reenvio saiu como duplicado, reforçando a impressão de "não lido". O prompt passou a dizer "linha do terminal = AA-MM-DD; ilegível → null", mas **o modelo não é determinístico** (o 3.7 deu `null` numa passagem e `2023-08-07` noutra no MESMO talão). Por isso a garantia está no código: `dataCompraSuspeita` (futuro, ou >60 dias antes da captura numa foto) → **usa a data da captura** + `precisa_revisao`; a leitura original fica no `extracao_json`. PDFs antigos (arquivo) não sinalizam.
- **Timeout próprio da extração (2026-08-11):** 120 s (`OPENROUTER_TIMEOUT_EXTRACAO_MS`) em vez dos 20 s interativos — um talão denso levou 23 s e falhava 3× com "operation was aborted".
- **Talão sem valores (2026-07-01):** total ≤0 e nenhum item com preço (resumo LidlPlus, foto cortada) → falha sem retry e sem persistir uma compra de 0 €.

### 4.5 Verificador de nomes independente — outra família, prompt cego, falha visível (2026-09-29)

**Problema.** A 2.ª opinião (§4.3) estava presa ao `gemini-3-flash-preview` (default no código, sem `.env`): (1) entre 2026-06-30 e 2026-08-15 era **o mesmo modelo** do extrator e depois ficou na mesma família — a "2.ª opinião" não era independente (regra dos votos cross-família: a mesma família erra igual); (2) é `preview`; se sumisse, o `catch` devolvia `[]` e a verificação **desligava-se em silêncio**.

**Banco de provas.** 31 talões de imagem reais (7 cadeias; só os pós-migração do servidor ainda têm a imagem), 106 linhas: as de `verificacao_nome` que sobrevivem (ground truth; as do #295 conferidas à mão na imagem) + linhas RARAS (nome único na BD = as difíceis). Script temporário no servidor, read-only (sem `processarNota`); depois uma simulação do voto completo com o `buscarCatalogo` real. 14 modelos não-Google (OpenAI, Anthropic, Qwen, Mistral, xAI) contra o gemini.

| Achado | Dados |
|---|---|
| **O prompt ancorava.** Com `lemos "X"`, os não-Google devolviam X | 1.ª ronda: ~95% "concordam" com a leitura 1 — e copiam os 4 erros do #295 ("DOLA OKA"/"LAY SKYR"/"AUDAC"/"ROLA COZ CHE"); só o gemini lia "CEBOLA ROXA". Às cegas a concordância caiu para ~55% |
| **Às cegas, nenhum relê como o gemini** | CER: gemini 4,7% · sonnet-5 14,1% · qwen3.8-max 15,7% · gpt-6-sol 19% · gpt-4.1-mini 26–31% · haiku-4.5 44%. `detail:high` e "transcreve tudo e emparelhamos pelo preço" não ajudaram |
| **O erro típico é trocar a linha** — e o catálogo "confirma" | sem salvaguardas, o voto gravava produtos errados ("CBIPACK ESCOVA"→"SALMÃO FUMADO", gpt-4.1-mini: 17 correções erradas; até o gemini: 2) |
| **Salvaguardas** (opinião = outra linha do talão; semelhança < 0,6) | trocas ≤0,54 vs releituras legítimas ≥0,60 → 0 correções para outro produto em TODOS os modelos |
| **Voto final, sonnet-5** | 81 confirmados · 3 corrigidos certos · **0 errados** · 22 dúvidas (gemini: 85 · 4 · 1 · 16). ~$0,011 por talão com suspeitos (só corre quando há suspeitos) |

**Decisão:** verificador = `anthropic/claude-sonnet-5`, prompt cego (âncora = preço + ordinal quando há preços repetidos), salvaguardas no voto, falha visível (`nao_verificado` em `verificacao_nome` + `motivo`; `fatura_job.verificacao_nomes`; migração 098). **Custo honesto da independência:** corrige menos sozinho do que o gemini corrigia (ex.: no #295 lê "TABUA ROXA" onde está "CEBOLA ROXA" → fica em dúvida, não corrige) — troca-se auto-correção por **zero correções erradas** e uma 2.ª opinião que de facto é outra. **Limite:** nas linhas "raras" a referência é a leitura do extrator gemini (favorece o gemini); os erros perigosos foram conferidos à mão. Reverter/trocar: `OPENROUTER_MODEL_VERIFICACAO` no `.env` + restart (o runtime avisa se ficar na família do extrator).

### 4.6 Leitura mais rápida: menos raciocínio + índice do catálogo (2026-12-15)

**Queixa do dono:** a leitura demora. Medido em produção (24 jobs): média 24 s, máx. 71 s — **duas metades**: a leitura VLM (10–22 s) e os passos pós-gravação (5–20 s).

**1) VLM.** Nunca se enviava `reasoning`, logo o `gemini-3.7-flash` raciocinava em `medium` (quase metade dos tokens de saída). Triagem de 29 configurações em 5 talões, final de 5 em mais 10 talões × 2 passagens, só leitura. Final (mesma ronda, 20 leituras por modelo):

| modelo @ esforço | soma fecha | mediana | máx. | $/talão |
|---|---|---|---|---|
| 3.7-flash @ medium (antes) | 19/20 | 20,9 s | 50 s | 0,0195 |
| **3.7-flash @ low (agora)** | 18/20 | **14,2 s** | 23,6 s | 0,0124 |
| 3.8-flash @ low | 19/20 | 14,6 s | 23,6 s | 0,0130 |
| 3.6-flash @ minimal | 16/20 | 9,3 s | 14,6 s | 0,0126 |
| claude-haiku-5.5 @ none | 12/20 | 7,1 s | 12,1 s | 0,0019 |

Nomes: em 457 linhas, o `low` diverge da maioria das leituras Gemini tanto como o `medium` (5 vs 8). Os baratos/rápidos (haiku-5.5, deepseek-v4.1, gpt-6-luna, qwen4, mimo, nemotron…) erram valores e nomes (haiku: 60 valores e 67 nomes fora em 428). Gemini 4 (hydrogen/neon) e 3.8 @ medium: 5/5 na triagem, mas ~30 s. **Limite:** a referência dos nomes é a maioria Gemini, não uma transcrição humana; 3.7 e 3.8 em `low` estão empatados dentro do ruído.

**Decisão (dono):** 1.ª leitura em `low`; **se a soma não fechar, a releitura de correção sobe para `medium`** (`OPENROUTER_ESFORCO_EXTRACAO` / `OPENROUTER_ESFORCO_CORRECAO`; vazio = não enviar). Só no talão por imagem — as outras chamadas não mudam.

**2) Pós-gravação.** `buscarCatalogo` percorria o catálogo INTEIRO em memória (cresceu para ~840 mil linhas com BR/pet/farmácia) por item, e duas vezes (canonicalizar + suspeitos): ~0,7 s de CPU por busca, com o servidor parado para todos. Passou a usar um **índice token→linhas** (`indexarTokens`/`linhasCandidatas`): **669 → 66 ms** por busca, resultado idêntico byte a byte em 150 descrições reais (+ teste puro contra a varredura completa), e textos repetidos guardados uma só vez (RSS 1,20 → 0,87 GB). **Arranque:** o catálogo carrega-se 3 s depois de o serviço arrancar (`aquecerCatalogo`, `server.js`), em lotes de 10 mil linhas para não parar o servidor (maior paragem 7,9 s → 0,2 s); quem chegar a meio espera pelo MESMO carregamento (`umaVez`).

### 4.7 Modelos de IA: retirada do 2.5-flash, escolha atual e modelos gratuitos (2026-12-15)

**O que aconteceu.** O `google/gemini-2.5-flash` foi retirado pelo fornecedor (404). Voz, perguntas, traduções, receitas e avaliação por perfil usavam-no e ficaram sem responder desde meados de novembro, sem aviso. Os talões não foram afetados (outro modelo).

**Em uso agora** (definidos em `config.js`; o `.env` já não fixa modelos):

| função | modelo | reserva |
|---|---|---|
| texto, voz, perguntas, traduções | `google/gemini-3.1-flash-lite` | `gemini-3.5-flash-lite` |
| leitura de talões e fotos | `google/gemini-3.8-flash` (`low`; correção em `medium`) | `gemini-3.5-flash` |
| 2.º voto da tradução | `openai/gpt-4o-mini` | `gpt-6-luna` |
| verificação de nomes | `anthropic/claude-sonnet-5` | `claude-sonnet-5.5` |
| conferência do produto escolhido (sem raciocínio) | `anthropic/claude-haiku-5.5` | `claude-haiku-4.5` |

O extrator mudou porque o `3.7-flash` tem fim marcado para 2027-01-28; o 3.8 empata com ele (tabela do §4.6).

**Para não repetir** (`src/modelos.js`, tabela curada): cada pedido leva a reserva da mesma família, que entra sozinha se o titular falhar; e os modelos em uso são comparados com a lista do OpenRouter — retirado ou a ≤60 dias do fim → aviso no log e em /admin › Custos.

**Texto/voz testados** (7 perguntas reais com ferramentas, traduções, ditado de lista): `3.1-flash-lite` 7/7 em 2,3 s e todas as listas certas; `3.5-flash-lite` perdeu um item ditado; `haiku-5.5`, `deepseek-v4.1-flash` e `gpt-6-luna` 7/7 só em texto.

**Gratuitos: avaliados, NÃO adotados.** `muse-ember-1.1:free` 7/7 perguntas mas 6,2 s; `nemotron-3.5-super-vl:free` 7/7 perguntas e 3/4 traduções; ambos só 2/5 nos talões. `gemma-4-31b:free` respondeu quase sempre 429. `glm-5.3:free` ficou por avaliar (erro do teste). O gasto total são ~$1,2 em 90 dias: não paga a lentidão, os limites e a possibilidade de os dados serem usados para treino.

### 4.8 Talão visível em segundos (2026-12-15)

Três mudanças, medidas com talões reais:

1. **Saída compacta do VLM** (`PROMPT_EXTRACAO`, `completarItens`): JSON numa linha, campos vazios omitidos e repostos no código. O tempo é quase todo a escrever a resposta. 105 talões, mesma configuração: mediana **10,0 → 4,7 s**, máximo 27 → 9 s, custo −41%. Qualidade equivalente: total certo em 105/105 nas duas; soma fecha em 98 vs 101 (os restantes vão à correção automática); data certa 98 vs 99; 0 nomes trocados nas duas.
2. **Mostrar antes de corrigir** (`processarNota.js`): a 1.ª leitura grava-se e aparece logo. Se a soma não fecha, fica "a rever" e a correção corre a seguir, trocando os itens numa transação (`substituirLeitura`). Porquê: a correção com raciocínio `medium` leva 10–60 s; testada em `low` (4–10 s), só fechou 2 em 8, por isso ficou em `medium`. Exceção: leitura sem valores corrige-se antes de gravar.
3. **Perguntas ao LLM em paralelo** (`prepararNomesNovos`, até 6): só a parte que não toca em SKUs; a decisão de procurar/criar SKU continua em fila (em corrida criava duplicados).

Ensaio completo em 5 talões (4 dos difíceis), numa transação anulada: visível em **3,5–8,7 s**; tudo concluído em 5–66 s (o tempo longo é a correção, já com o talão no ecrã).

Contrato: enquanto faltam passos, `fatura_job.estado` continua `em_analise` (para retomar após um reinício), mas `GET /api/faturas/jobs` devolve `pronto`/`precisa_revisao` + `a_concluir: 1`, e `GET /api/faturas/:id` traz `nota.a_concluir`. `GET /api/faturas/itens` deixa esses talões de fora: o telefone descarrega cada item uma só vez e guardaria nomes provisórios.

---

**Na posição certa em ~2–3 s (2026-12-15):** o modelo escreve primeiro a loja, a data e o total. A 1.ª leitura é recebida à medida que é escrita (`lerFluxo` em `openrouter.js`, `cabecalhoParcial` em `extract.js`); mal o total está completo, o job ganha `loja_nome`/`total`/`data_compra` e Minhas compras mostra-o como uma linha na sua data, "lendo os itens…" (`v2/talaoPosicao.js`). O cartão no topo fica só para os primeiros segundos, falhas e repetidos. **Repetido reconhecido pelo cabeçalho** (`duplicadaPeloCabecalho`): mesma cadeia, dia e total E o mesmo nº de documento ou a mesma hora ao minuto → a leitura pára ali; qualquer dúvida segue para a dedup completa, que não mudou. Medido em 16 talões reais: loja+data+total em 2,0–3,5 s (uma vez 11,7 s e outra 38 s, por lentidão do fornecedor).

### 4.9 DeepSeek V4.1 Flash e trabalho no telefone — medições (2026-12-19)

**DeepSeek (`deepseek-v4.1-flash-1214`) não serve para ler talões.** 30 talões reais, mesma imagem e mesmo prompt:

| | total certo | soma fecha | linhas com nome diferente do gravado | mediana | custo/talão |
|---|---|---|---|---|---|
| gemini-3.8-flash `low` (atual) | 30/30 | 26/30 | 7 de 252 | 4,2 s | 0,0055 USD |
| DeepSeek `low` | 30/30 | 25/30 | 53 de 253 | 12,4 s (máx. 171 s) | 0,0021 USD |
| DeepSeek sem raciocínio | 28/30 | 20/30 | 78 de 275 | 2,1 s | 0,0004 USD |

O motivo é a falha, não a média: numa foto difícil inventou produtos plausíveis que não estão no talão. Usá-lo primeiro e o Gemini só quando a soma não fecha baixava para 0,0033 USD, mas nas leituras que fecham ainda há 18 de 183 linhas (10%) diferentes do gravado (Gemini: 4 de 212). Ressalva: o gravado veio do Gemini, o que o favorece na contagem de nomes. O OpenRouter distribuiu os pedidos por mais de dez fornecedores.

**QR fiscal** (nos talões portugueses; traz NIF, data, nº e total): lido sem IA em 56 de 123 imagens guardadas, já reduzidas a 1100 px. Data certa em 56/56; total em 55/56 (a exceção é um depósito devolvido, abatido depois do total: total do QR ≠ valor pago). Muitas falhas são o QR fora do enquadramento.

**Enquadramento:** nas 101 fotos, o texto ocupa 36% da largura (mediana). Reduz-se para 1100 px ANTES de recortar, por isso o talão fica com ~400 px. A v1 já recortava (`scanner.js`); a v2 usa a câmara simples.

**OCR local** (PP-OCR genérico, num PC, sobre as imagens já reduzidas): nomes lidos a ≥90% de semelhança — Lidl 271/278, Mercadona 562/581, Aldi 182/197, Continente 143/251. Promissor nos três primeiros, insuficiente no Continente com estas fotos. Por medir: o mesmo com o talão recortado do original e num telefone.

### 4.10 O telefone prepara a foto: recorte, QR fiscal e aviso de corte (2026-12-19)

`frontend/src/v2/talaoFoto.js` (`prepararFoto`) corre na foto ORIGINAL, antes de reduzir e enviar. Qualquer falha envia o ficheiro como veio.

1. **Recorte** (`v2/talaoRecorte.js`, puro, sem OpenCV). Procura TEXTO (muitos traços separados sobre papel neutro), não claridade: mesa branca, madeira clara e reflexos também são claros. Só corta os LADOS, abrange todas as colunas com texto e só corta se a faixa ocupar ≤75% da largura. Medido em 132 fotos reais (OCR com posições): **nenhuma perdeu texto do talão**, e assim ficou em todos os limiares vizinhos. Corta em cerca de 55–60% das fotos; nas outras (quase sempre madeira clara) envia a foto a 1600 px em vez de 1100. Os limiares foram afinados nas mesmas fotos em que foram medidos. Capturas de ecrã (<1500 px de largura) não se cortam.
2. **QR fiscal** (`normaliza/qrFiscal.js`, partilhado): leitor do telefone (`BarcodeDetector`), com o ZXing de reserva (11 de 20 nas fotos guardadas, já reduzidas; desde então tenta primeiro a meia escala, porque falhava com um QR muito grande). Vai o TEXTO do QR; o servidor interpreta-o outra vez. Com ele: a loja (pelo NIF já conhecido), o dia e o total aparecem logo ao enviar; um talão já guardado é reconhecido **antes de qualquer IA** (código único ATCUD, ou NIF + dia + nº); dia, nº e NIF do QR ganham à leitura. O **total não ganha**: com depósito devolvido, o do QR é maior do que o pago. QR cujo dia E total não coincidem com a leitura é de outro papel → ignorado.
   **Repetido decidido no telefone:** `v2/taloesLocais.js` guarda a lista de talões da casa (a de `GET /api/faturas`, agora com NIF, nº e ATCUD). Se o QR já lá está, avisa sem enviar a foto, também sem rede; com rede confere a lista atual e, se o talão foi entretanto apagado, envia-o como novo. O servidor mantém a mesma verificação (`acharTalao`, código partilhado), porque outra pessoa da casa pode ter lido o talão primeiro. A mesma cópia dá a loja pelo NIF antes do envio e faz as Compras abrirem sem rede.
3. **Aviso de corte:** sem QR e com texto até à borda de baixo → "O talão parece cortado", com a foto, "Tirar outra foto" e "Enviar assim mesmo". Nunca bloqueia. A frequência de avisos a mais só se sabe com fotos à resolução da câmara (as guardadas estão reduzidas).

### 4.11 Talão em PDF sem IA (2026-12-22)

O PDF digital traz o texto exato e cada cadeia imprime sempre da mesma maneira: não precisa de IA. `ingest/pdf.js` refaz as linhas
impressas pela posição; `ingest/talaoPdf.js` lê Pingo Doce, Continente e Mercadona (2.ª via do portal). Cerca de 1 em cada 5 talões.

- **Só aceita o que percebe por inteiro:** todas as linhas da zona dos produtos reconhecidas; soma das linhas, das poupanças e o total a
  pagar iguais aos impressos; e a soma por taxa de IVA igual à tabela do talão (exceto com desconto da nota). À mínima dúvida → IA, como antes
  (aviso `[talaoPdf] vai para a IA: motivo` no log; se aparecer muito, a cadeia mudou o formato).
- **Medido nos 41 PDFs guardados (30 compras, 236 linhas):** 41 lidos, todos a fechar. Contra o que a IA tinha gravado: nenhum preço impresso
  diferente; 22 nomes melhores ("EXTRA 120G" → "FIAMBRE P EXTRA 120G", "PĂO" → "PÃO") e as promoções do Pingo Doce no produto certo
  (em 4 talões a IA tratou-as como desconto da nota e o produto ficou com o preço sem promoção).
- **Tempo:** gravado em <0,1 s (a IA levava vários segundos). O código único do talão (ATCUD) também fica guardado.
- **Lidl:** partilha o talão como imagem, não PDF → §4.12. Cadeia nova = um leitor + um caso em `test/talaoPdf.test.mjs`.

### 4.12 Talão digital do Lidl sem IA (2026-12-22)

O Lidl Plus partilha o talão como JPEG: imagem limpa, sempre com a mesma letra de largura fixa. `ingest/letras.js` corta a imagem numa grelha
e compara cada casa com a média das letras já vistas (`letrasLidl.json`, 77 letras tiradas de 22 talões; só o desenho das letras, sem dados);
`lidlSite.js` percebe as linhas (as mesmas do site do Lidl); `talaoImagem.js` decide se aceita.

- **As contas protegem os preços, não os nomes.** Por isso cada letra traz a folga para a segunda mais parecida, e uma só letra duvidosa num nome
  manda o talão para a IA. Gémeas (O/0, I/l/1, S/5) decidem-se pela palavra. Também têm de fechar: cada linha, total, pagamento, IVA por taxa, as duas datas.
- **Medido (cada talão lido sem usar as suas próprias letras):** 17 de 22 aceites, 0 erros; os 5 que faltam têm menos de ~7 px por letra, letra rara
  ou estão cortados. Com uma letra manchada (50 posições): 30 nomes certos, 20 para a IA, 0 errados. Limiares em `REGRAS`; mexer só com nova medição.
- **O telefone encolhia estas imagens para 3000 px de altura**, o que tirava definição aos talões compridos. Agora vão no tamanho original (`v2/talaoFoto.js`,
  proporção > 2,3); para a IA continuam a ir com a altura de antes (`imagem.js`). Falta confirmar com o primeiro talão real no tamanho original.
- **Tempo:** gravado em ~0,7 s. **IA grátis foi ponderada e não adotada** (limites diários, privacidade do NIF, erros de valores).

### 4.14 Quanto custaria na loja (medido em 2027-01-01)

Só interessa se o app for publicado; com um usuário o custo não conta. Preços e modelos desta data.

| | US$ |
|---|---|
| Ler a foto de um talão | 0,006 |
| Talão numa casa com histórico (leitura + nomes) | 0,005–0,010 |
| Talão numa casa nova, todos os produtos por conhecer (estimativa: 10,6 linhas, sem lotes) | ~0,013 |
| Talão em PDF, ou imagem do Lidl, lido por regras | ~0,001 |
| Análises de produto e voz, por casa e mês | ~0,05 |

Uma casa como esta (~28 talões por mês, 2026-07 a 12) fica em ~US$0,20–0,45 por mês. Amostra pequena (7 talões com os modelos atuais): refazer com `custo_chamada` antes de decidir um preço.

**Falta para haver mais do que uma casa** (o trabalho grande, não a IA): separar os dados — só `fatura_job` tem usuário; lista, talões, despensa e perfil são comuns a todas as contas. Depois: custo e limite por casa (`custo_chamada` não diz de quem é), mais do que um talão a decidir ao mesmo tempo (`naVez` é uma fila única) e rever as licenças das fontes (a tabela FAO é só para uso não comercial).

## 5. Subsistema B — Consulta por nota de voz (o foco)

### 5.1 Fluxo (assíncrono, estilo WhatsApp)
Gravo → envio → transcrição + interpretação → **resposta em texto**. Sem streaming, sem tempo real, **sem TTS** no MVP. Resposta falada só se mais tarde quiser conversa de ida-e-volta.

### 5.2 Transcrição — experimentar e decidir depois
O OpenRouter (desde maio/2026) cobre áudio com a mesma chave. Duas vias a comparar, ambas dentro do OpenRouter:

- **Via 1 — STT separado:** endpoint dedicado `/api/v1/audio/transcriptions` (áudio base64 → JSON com texto), depois o texto vai ao LLM. Dá transcrição visível para debug; melhor para ver onde o STT erra em português europeu. Modelos: Whisper, GPT-4o Transcribe, Voxtral.
- **Via 2 — áudio direto:** `/api/v1/chat/completions` com conteúdo `input_audio` — o modelo transcreve + interpreta num só passo. Menos código, menos visibilidade do passo de transcrição.

*Detalhe de implementação:* áudio tem de ir **base64** (URLs não são suportados para áudio). Não é preciso nada fora do OpenRouter — Whisper local fica como opção apenas se quiser, por custo ou privacidade.

### 5.3 Interpretação — tool use (não slot-filling)
Dar ao LLM as funções de consulta como **ferramentas (function calling)** e deixá-lo traduzir a consulta em chamadas. Lida com fraseados imprevistos e perguntas compostas. Funções a expor:
- `buscar_ultima_compra(produto)`
- `comparar_precos_por_loja(produto)`
- `historico_preco(produto, intervalo)`
- `total_gasto(categoria_ou_produto, periodo)`

Exemplo: *"quanto paguei pela manteiga e onde"* → modelo chama `buscar_ultima_compra("manteiga")` → recebe `{preco:2.19, loja:"Pingo Doce", data:"2026-05-28"}` → responde em texto: *"Pagaste 2,19 € no Pingo Doce, a 28 de maio."*

### 5.4 Alerta de português europeu
Testar o STT cedo com a minha voz, sobretudo nomes de marca ("Mimosa", "Pingo Doce") e preços ditos em voz alta ("dois e dezanove"). Se a transcrição escorrega, o tool use recebe lixo e a resposta sai errada — é o ponto de falha mais provável da cadeia.

---

## 6. Modelo de dados (conceptual)

Sem `user_id` (utilizador único). Entidades mínimas:

- **fatura** — loja, NIF, data/hora, total impresso, total reconciliado, caminho do ficheiro original.
- **item** — fatura_id, descrição_original, descrição_normalizada, sku_normalizado_id, quantidade, preço_unitário, preço_líquido, flags (`is_clearance`, `desconto_direto`, `is_non_product`).
- **sku_normalizado** — nome canónico, marca, formato/peso, categoria (é o que liga o mesmo produto entre lojas/datas).
- **loja** — nome, cadeia, localização em Braga.

Entidades do **eixo saúde** (v0.75):
- **produto_ean** — produto identificado por EAN: o que o VLM leu do rótulo (`vlm_json`) e o que o OFF tem (`off_json`), fundidos por campo. Liga ao `item` da nota (e ao SKU).
- **produto_foto** — as fotos do rótulo guardadas, ligadas ao item.
- **produto_analise** — cache da análise factual (por EAN, ou `sku:<id>` para frescos).
- **produto_generico** — caracterização pelo nome (fresco/processado + nutrição típica), por SKU.
- **produto_nome** / **nome_sugestao** — variantes de nome vistas (talão/canónico/VLM/OFF) e a sugestão de nome canónico para o operador rever (modelo de 3 níveis, §11).
- **categoria_nutricao** — nutrição **por categoria** (mediana + dispersão do OFF), cache reusável.
- **perfil_membro** — perfil nutricional por membro (texto + resumo estruturado), um ativo de cada vez (§13).

(Schema detalhado em `Schema_e_Funcoes_ToolUse.md`; isto fixa as entidades e o porquê de cada uma.)

---

## 7. Autenticação — DECISÃO FECHADA (2026-06-04): Google OAuth + `SUPERUSER_EMAIL`

**Decisão:** o servidor **vai estar exposto à internet**. Logo, usa-se **Google OAuth completo** (Authorization Code no backend, sessão em JWT em cookie httpOnly) + `SUPERUSER_EMAIL`, exatamente como no runbook do 1417 (padrão já testado).

**Porquê:** estando a PWA pública, o OAuth protege a app e o `SUPERUSER_EMAIL` garante que **só o meu email** entra. Foi a opção mais restritiva — e, com o servidor exposto, é a única coerente. A alternativa "auth mínima/nenhuma" só fazia sentido em rede local/VPN, que ficou de fora.

**Consequência de design (importante para os Blocos 2 e 3):** como a app fica exposta, a proteção dos endpoints **não é opcional**. São duas camadas distintas, ambas necessárias:
- `SUPERUSER_EMAIL` controla **quem** entra (na callback do OAuth).
- O **middleware de auth nas rotas** impede chamadas **anónimas**. Os endpoints de **upload de fatura** e de **consulta** exigem sessão autenticada — sem isso, qualquer pessoa que descubra o URL pode gastar a chave OpenRouter ou escrever na BD. Confirmar que o middleware cobre estas rotas quando forem implementadas.

---

## 8. Infraestrutura (resumo do runbook — detalhe no ficheiro de bootstrap)

Padrão do 1417, sem quebrar os projetos vizinhos (pitacos.ai, 1417):

- **Stack:** Node/Express + React/Vite (PWA) + MySQL no host + Apache (proxy + serve `dist/`) + Let's Encrypt.
- **Isolamento:** utilizador Linux próprio, BD `app_<PROJ>` e user MySQL próprios (GRANT só em `app_<PROJ>.*`), porta local própria — **`4200`** (confirmar livre com `ss -tln`).
- **Backend:** serviço systemd `<PROJ>-backend.service`, dotenv a partir do WorkingDirectory.
- **Uploads:** `/var/lib/<PROJ>/...` para faturas; **acrescentar um diretório próprio para notas de voz** (não estava no runbook). Apache `LimitRequestBody` 12 MB chega de sobra para áudio curto e fotos de fatura.
- **Segurança de processo:** sudo temporário durante a instalação, **revogado no fim**; `.env` chmod 600; UFW com SSH (22) libertado antes de habilitar.

### 8.1 Variáveis de ambiente relevantes para a IA (valores no `.env`, não aqui)
- `OPENROUTER_API_KEY` — usar a chave de laboratório existente, com limite de gasto partilhado por todos os projetos de laboratório (decisão tomada). O limite plafona o risco de custo.
- `OPENROUTER_MODEL` — opcional; o valor em uso está em `config.js` (§4.7); trocável por string para as comparações.
- `OPENROUTER_TIMEOUT_MS` — 20000 herdado; **vigiar** — pode ser curto para uma imagem de fatura grande num VLM. Subir se necessário.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_CALLBACK_URL` / `SUPERUSER_EMAIL` — só se a auth OAuth for confirmada (§7). Para projeto realmente separado, criar um OAuth Client novo em vez de reusar o do 1417.

---

## 9. Ordem de construção sugerida

1. **Bootstrap de infra** pelo runbook (utilizador, BD, systemd, Apache, HTTPS, smoke test).
2. **Ingestão**, só Continente + Pingo Doce, começando por VLM direto — objetivo: ter ~30-50 faturas minhas estruturadas na BD.
3. **Funções de consulta em texto** — implementar as 4 funções (§5.3) e testá-las escrevendo as perguntas, sem voz ainda. Validar a lógica de dados antes do áudio.
4. **Camada de nota de voz** — gravar áudio na PWA → transcrição/interpretação (Via 1 ou 2) → resposta em texto.
5. **Comparações** (o verdadeiro produto deste laboratório): VLM vs. OCR+LLM; STT-separado vs. áudio-direto; português europeu em cada STT.
6. **Esticar:** restantes cadeias; normalização com embeddings para consulta cross-loja; e — só se quiser conversa falada — TTS (também já disponível no OpenRouter) e eventual modo tempo real.

---

## 10. Decisões em aberto (a fechar com dados / com o Claude Code)

1. **Transcrição da voz:** STT separado vs. áudio-direto — decidir após experimentar (§5.2).
2. ~~**Leitura de fatura:** VLM direto vs. OCR+LLM — decidir após comparar (§4).~~ **FECHADA (2026-06-07):** VLM-direto p/ imagem, texto-do-PDF+LLM p/ PDF; OCR dedicado para fotos rejeitado por qualidade/risco. Custo é neutro entre modalidades — só o modelo pesa. Ver §4 (dois head-to-heads + análise de custo).
3. ~~**Autenticação:** depende de o servidor estar ou não exposto à internet.~~ **FECHADA (2026-06-04):** servidor exposto à internet → Google OAuth + `SUPERUSER_EMAIL` (§7). Entretanto, **portão temporário** (`ENABLE_TEST_AUTH`, HTTP Basic) protege as rotas até o OAuth ficar ativo.
4. **Fonte da identidade do produto (EAN vs. nome).** O EAN é a identidade forte (liga ao OFF e desambigua). Decisão *de facto*: **preferir o EAN** (da linha do talão > do rótulo lido > digitado), validado pelo dígito verificador; o nome é o *fallback* (e a via dos frescos). Falta consolidar a fusão das três camadas de nome (§11) num **Produto Mestre** estável.
5. **Validação anti-foto-do-produto-errado (em aberto).** Acontece o utilizador fotografar **outro** produto que não o item da nota (ex.: um Skyr no lugar de um Kefir). É preciso (a) **prevenir** — passar a `descricao_original` ao VLM e pedir veredicto `corresponde_nota`, avisando se divergir; e (b) **corrigir** — botão "Remover identificação / refazer" que limpa EAN/fotos/análise do item. **A tratar.**

6. **OCR no dispositivo (app nativa) — reabrir a leitura de talão p/ cortar custo (discussão 2026-06-11; decidir quando for nativo).** O maior custo de IA é a ingestão de talões; a *leitura da imagem* é metade dela (a outra metade é a normalização item-a-item, que se corta com o catálogo determinístico). A decisão #2 fechou "OCR-para-foto rejeitado" **com Tesseract** — mas isso é específico do Tesseract (fraco). **Os OCR NATIVOS de 2026 (Apple Vision · ML Kit Text Recognition) são estado-da-arte, correm no dispositivo, de graça, e devolvem bounding boxes** (posição de cada palavra → resolve a estrutura em colunas que o Tesseract perdia). **Arquitetura proposta:** telefone faz `scan → dewarp → OCR nativo (texto + posições)`; servidor recebe o **texto** e parseia com um **LLM de TEXTO barato** → vira o **mesmo caminho do PDF** (que já reconcilia 16/16). Ganhos: **leitura ~80% mais barata** (VLM-imagem $0,0043 → LLM-texto $0,0008; OCR grátis no telefone) + **privacidade** (a imagem, dado pessoal, nunca sai do telefone). **Sinergia decisiva:** já está decidido ir nativo (Capacitor + document scanner do ML Kit para recorte/endireitar — ver "Talão certinho" no CLAUDE.md); o **ML Kit traz o Text Recognition na mesma caixa**, e o scanner entrega imagem **endireitada e realçada** → OCR muito mais fiável. **Risco a validar:** qualidade do OCR em papel térmico, sobretudo as linhas de €/kg (peso variável) — o VLM "percebe" o layout, o OCR+LLM tem de o reconstruir das posições. **Como decidir (objetivo):** quando o scanner nativo estiver no app, correr **head-to-head OCR-nativo+texto-LLM vs VLM** nos mesmos talões reais, com a **taxa de reconciliação** como juiz (sinal já existente). **Destino lógico (prematuro hoje):** LLM pequeno no próprio telefone (Apple Intelligence / Gemini Nano) a parsear → custo servidor zero + offline total; modelos pequenos ainda são pouco fiáveis na reconciliação.

7. **Decisões fechadas na sessão de scans 2026-06-12** (detalhe no CLAUDE.md e em `Exploracao_Marca_e_Fontes.md`):
   - **Resolução do nome de um EAN é PT-first:** nome de loja PT do nosso catálogo (mesmo EAN) > OFF traduzido por LLM (síncrono no scan→lista via `?pt=1`; em fundo nas fichas; auto-cura da base). Caso-prova: Barilla Penne — "Massa Penne Rigate Barilla" (Continente) vs "Penne Rigate No. 73 Durum Wheat…" (OFF).
   - **Classificação tem DUAS lentes:** de **loja** (corredor, `sku.grupo` — massa/arroz/cereais em *mercearia*, padaria=só pão; serve comprar/explorar) e de **lista/consumidor** ("o que a coisa É": Massa, Pão, Cereais, Conservas + Mercearia residual; cabeçalhos da lista). Os genéricos a cortar do nome no display estão **associados à categoria** ("pasta" corta-se em Massa, fica em "Pasta de Dentes").
   - **Despensa = inventário por SCAN** (049), não derivado de compras.
   - **Preço de catálogo na lista:** item scaneado nunca comprado mostra o **menor** preço de catálogo entre lojas como "~€x · online" (referência, nunca critério/facto).
   - **EAN desconhecido nunca se descarta:** regista-se `pendente`; o scanner oferece "Identificar por foto" (VLM grava a ficha sob o EAN).
   - **Peso em falta cura-se por imagem** (ferramenta peso-pela-imagem, 051): catálogo→OFF→Google Images (SerpApi; o **CSE Google está bloqueado pela conta-revendedor IONOS**, 403 estrutural). SerpApi free=250/mês — chega ao uso lazy; alternativa futura: Brave (2k/mês) ou CSE com billing pessoal.
   - **Marca importa** (exprime gosto): vem da **ficha por EAN** (autoritativa) > deteção no nome. Problema anotado: OFF com marca errada (Buitoni≠Delverde) → proposta "guarda por prefixo GS1" no doc de exploração.

8. **Decisões fechadas na sessão 2026-06-16:**
   - **Árbitro multimodal para o conflito OFF↔VLM** (ideia do dono: "manda OFF + VLM + as FOTOS a outro VLM e deixa-o resolver"). Ao identificar por foto, quando o OFF e o VLM **discordam no nome/marca**, um VLM olha as fotos do pacote e decide qual é o nome e qual é a marca — melhor que uma regra fixa de prioridade, e resolve trocas/genéricos **em qualquer língua**. Caso-prova: chucrute ALDI alemão que o OFF tinha com nome e marca trocados e sem nutrição. Implementado em `arbitrarMarcaNome` (`ingest/produto.js`), chamado por `/identificar` só quando há conflito; o resultado entra na fusão (`fichaEan.js`, fonte `'arbitro'`) **abaixo do catálogo curado, acima de OFF/VLM**. Detalhe em [`Classificacao_Fusor.md`](Classificacao_Fusor.md) e no Schema.
   - **Scan de produto desconhecido → PEDIR FOTOS, não abrir ficha inútil.** Quando a ficha sai **magra** (`ficha_magra`: sem nutrição **nem** imagem), em vez de mostrar uma ficha vazia o app convida a fotografar o produto; a dica de captura sugere a **TABELA NUTRICIONAL (verso)** — é o que rende a nutrição (e dispara o árbitro acima). O `/info` expõe a flag `ficha_magra`.
   - **Perfil de saúde ESTRUTURADO** (§13): editor em **pílulas por 9 grupos** + texto livre + demografia. O perfil entra no prompt da avaliação como **bloco etiquetado** (`perfilParaTexto`, `ingest/perfil.js`), não JSON cru. Detalhe em [`Visao_Conselheiro_Saude_Alimentar.md`](Visao_Conselheiro_Saude_Alimentar.md).
   - **Nome do utilizador na saudação:** primeiro nome legível das claims OIDC (`given_name` do Google; `GET /api/me` devolve `nome`).

9. **Decisões fechadas na sessão 2026-06-17:**
   - **Base local no telefone, MEDIDA e que CRESCE.** Réplica de identificação+nutrição no IndexedDB (~63k EANs: catálogo PT + Mercadona-ES + EANs PT do `off_full`, com nutrição) para o scan responder **instantâneo/offline** — agora também na **v2** (antes só a v1). Princípio do dono: **"começar com menos, medir a taxa de hits, ajustar"** — LIDL/ALDI ficam **de fora de propósito** e a telemetria (`base_local_evento`; CLI `taxa_base_local.mjs` ou aba `/admin` "Base local") mede o miss e diz o que adicionar.
   - **A base CRESCE COM O USO.** Todo o EAN resolvido FORA do cliente (um miss, buscado no servidor) entra na `base_local` **partilhada de todos**, com nutrição/ingredientes (`upsertBaseLocal` no `consultarOuGuardar`, origem `uso`) → vira HIT na próxima sync. A 1.ª vez que se scaneia um LIDL/ALDI (ou qualquer produto novo), ele entra — a base **converge no que esta casa compra**. Sync por `seq` monotónico (migr. 068, o cursor por `ean` não apanhava inserções vivas). Detalhe no Schema (067-068) e no CLAUDE.md.
   - **Gémeo (sugestão "mesmo produto sob outro EAN") a 3 SINAIS.** O dono apanhou sugestões erradas que só partilhavam a marca + uma palavra genérica (Páprica *Doce*→Milho *Doce*; Filtros de *Café*→cápsulas de *Café*), e a foto do candidato era mostrada mesmo sem parecer. Fechado: (1) **nome/termos** condizem (`nomeCondizGemeo`); (2) **família** tem de bater + **nunca em não-alimento**; (3) **confirmação por IMAGEM** (CLIP, `confirmarGemeoPorImagem`) — a foto do candidato **só se mostra com `confirmada_imagem`** (score≥0.72 contra uma foto do utilizador); sem foto de referência (scan de código) fica escondida. A nutrição da sugestão continua (texto fiável). Detalhe no Schema + CLAUDE.md.
   - **Local-first sem "pisca" de nome.** A ficha v2 abre instantânea da base local; ao chegar o `/info`, **preserva o nome/marca** já mostrados (é o mesmo produto) e só enriquece nutrição/imagem/parecer. O parecer personalizado lê o `avaliacao.resumo` (era lido de um campo inexistente → cartão "Para X" vinha vazio). Ecrã "Consultar produto" ganhou a régua de navegação e o método "Produto" passou a "Foto".

10. **Decisões fechadas 2026-07 → 2026-09:**
   - **Data da compra é DATA-CALENDÁRIO, não instante** (2026-07-06, migr. 097): `DATE` na BD, string `'YYYY-MM-DD'` no transporte (`dateStrings`), `parseDia` no cliente. Compras só em PT por agora → a data impressa é a verdade, sem fuso.
   - **VLM = `gemini-3.8-flash`** (2026-12-15) — ver §4.7; critérios no §4.4. A leitura de data é protegida por código, não pelo prompt.
   - **App "Lista" (`/lista`, 2026-10-16)** — uma forma mais simples de fazer a lista do mercado: SÓ a lista, com a ajuda dos dados do BigBag. Decisões do dono: **lista separada** da do BigBag; vive em `bigbag.hal9klabs.com/lista` (mesmo login, instalável à parte); v1 = essencial (escrever com autocomplete, secções, riscar, quantidades, preço, "talvez precise de") + **voz** + **código de barras**; só para a casa. Escolhas técnicas (minhas): mesmo backend e BD (a ajuda já vive no servidor — `resolverItensLista`, autocomplete, cadência), só frontend novo com pacote próprio; lista escolhida por header `X-Lista` (migr. 099) para não mexer no contrato do BigBag. **Suposição registada:** um talão lido risca os itens comprados nas DUAS listas (o que se comprou, comprou-se). Fora da v1: refeições, despensa, base local offline (o scan precisa de rede).
   - **Jev (TypeSafe) avaliado e NÃO adotado** (2026-09-29). É um classificador não-generativo (escolha entre ≤255 opções / sim-não / escala; só texto; $0,042/M tokens de entrada, saída grátis; inglês primeiro, outras línguas "não tão bem"; sem fine-tuning; API própria `alpha/decisions`, não chat). No BigBag ~85% do gasto é leitura de imagem (fora do alcance do Jev); as chamadas que ele poderia fazer (`confirmar`, `classificar_tipo`, `match_produto`) custaram <$0,01 em 90 dias e correm em fundo → **sem ganho de custo nem de latência**. Único interesse real: **probabilidades calibradas** (hoje a `confianca` do `match_produto` é auto-declarada pelo LLM) como sinal pesado do fusor de categoria. **Reabrir** só com teste no golden set (precisão + calibração na escolha de família, em PT de talão).

### Eixo "saúde" — princípios já fechados (v0.75)
- **Factual, não clínico.** A análise descreve (Nutri-Score, NOVA, semáforo, E-números) com base em *standards* de rotulagem; **não diagnostica nem prescreve**.
- **Perfil = DADOS, nunca instruções.** O ficheiro do perfil é tratado como descrição da pessoa; os prompts barram *prompt injection*. Alergias verificadas de forma **determinística** (segurança não se delega a um LLM). Dados clínicos sensíveis **não versionados**.

### Backlog de visão (não fechado)
- **Contribuir as correções DE VOLTA ao Open Food Facts** (2026-06-16). O pipeline produz, com frequência, nome/marca/nutrição **melhores** que os do OFF (o árbitro multimodal, a fusão, o VLM do rótulo). Escrever esses ganhos numa base externa (OFF) fecharia o ciclo — mas é **decisão para outro momento**: precisa de conta/credenciais OFF, consentimento, e um **gate de confiança** antes de escrever. Anotado, não construído.

---

## 11. Identificação e ficha do produto (eixo "saúde", v0.75)

O talão dá um **nome abreviado** ("BOL DIGESTIVE AVEIA CNT 425GR"). Para aconselhar sobre saúde é preciso saber **que produto é** — marca, ingredientes, nutrição. Três caminhos, por ordem de força da identidade:

1. **EAN da linha do talão.** Alguns talões — sobretudo cash-and-carry (**Makro**) — imprimem o **EAN-13 do artigo** na primeira coluna ("Nº Código Artigo"). A extração capta-o (`item.ean`), **validado pelo dígito verificador** antes de gravar. Identidade forte, sem foto. Na ingestão, esses EANs são enriquecidos **automaticamente** pelo OFF (cria um `produto_ean` autónomo).
2. **EAN + fotos do rótulo** (utilizador). Endpoint `/api/produto/identificar`: o utilizador envia 1–10 fotos do mesmo produto (frente, ingredientes, tabela, validade, código de barras). Um **VLM** combina as faces e extrai nome/marca/quantidade/EAN/ingredientes/alergénios/**validade**/nutrição. Em paralelo, o **OFF** é consultado pelo EAN (manual ou lido na foto). Guarda-se **ambas as fontes** (`vlm_json`/`off_json`) + as fotos em disco, ligadas ao **item** da nota. O EAN só vale se passar o **dígito verificador** (apanha leituras erradas → evita produtos-fantasma).
3. **Caracterização genérica pelo nome** (frescos sem EAN). Um LLM classifica `fresco`/`processado` e, para frescos, dá a **nutrição típica por 100 g** (fruta/legume/carne são bem conhecidos das tabelas). Vive em `produto_generico`, por SKU. Frescos têm ficha **sem foto**.

A ficha (`/api/produto/info`) **consolida** tudo o que sabemos por item OU por EAN: funde as várias linhas `produto_ean` (preenche lacunas, 1.º valor não-nulo ganha), lista as fotos, e escolhe a **melhor fonte por campo** (ingredientes do rótulo > OFF; nutrição: OFF > VLM > genérico).

**Resolvedor ÚNICO da ficha por EAN — DECISÃO FECHADA (2026-06-13).** Pergunta do dono: "não verificamos todas as nossas fontes desse EAN para produzir a melhor informação possível?" — não verificávamos; a gravação era "first-wins com remendos" espalhada por 5 módulos. Agora a ficha gravada (`produto_ean`) é a **FUSÃO campo-a-campo de TODAS as fontes locais** (linhas de catálogo do EAN + dump OFF + OFF live gravado + VLM), com a tabela de prioridades **num só sítio** (`normaliza/fichaEan.js`) e proveniência por campo em `produto_ean.fusao` (052). Decisões do dono: (1) **nutrição invertida** — catálogo-oficial > OFF (crowdsourced) > VLM-plausível; (2) **divergências só se registam** (sem worklist); (3) **backfill aplica e regista** o diff para revisão posterior; (4) **nome**: limpar marca+formato dos candidatos primeiro — a maioria colapsa — e só o resíduo se arbitra (consenso de tokens ≥2 fontes; nativo > traduzido-por-léxico; nunca vazio). 'manual' nunca é sobrescrito; a tradução LLM (`garantirFichaPT`) corre FORA da fusão e sobrevive a re-fusões (o valor 'anterior' concorre). Idempotência provada no backfill (ronda final: 0 mudanças em 206 fichas).

**Câmara inteligente do rodapé.** A mesma câmara distingue **talão** de **código de barras / produto**: `/api/produto/foto` classifica a imagem (talão/produto/outro). Se for produto, tenta o EAN (do rótulo, ou via OFF por **nome**) e devolve a consulta. Há ainda um **scanner ao vivo** (zxing, `@zxing/browser`, carregado *on-demand*) e um *fallback* que lê o EAN de uma **foto** do código (VLM, `/api/produto/ler-ean`). Consultar um produto pelo EAN sem ligação a nota (`/api/produto/consultar`) busca na base → OFF e **guarda** para uso futuro.

**Modelo de 3 níveis de nome.** A mesma entidade tem três nomes, e os três importam: **(1) nota** = abreviatura do talão (`item.descricao_original`); **(2) produto real** = nome com marca, ancorado no **EAN** (`produto_ean.nome`, `produto_nome` guarda todas as variantes vistas: talão/canónico/VLM/OFF — o OFF pode vir noutra língua); **(3) nome normalizado** = **família genérica sem marca** (`sku_normalizado.nome_canonico`, ex.: "Ketchup", não "Ketchup Heinz"). O operador tem uma **sugestão de nome canónico** (`nome_sugestao`, gerada por LLM das variantes) para rever e aplicar/rejeitar.

## 12. Análise factual (não clínica) do produto

`/api/produto/analise` gera (e **cacheia** por EAN, ou por `sku:<id>` para frescos) uma análise estruturada a partir dos dados consolidados:

- **Nível de processamento** (NOVA 1–4 + rótulo + porquê).
- **Nutri-Score** (grau + porquê pelos nutrientes), mostrado no **selo oficial** A–E.
- **Semáforo nutricional UK FSA**: cor por nutriente (gordura/saturados/açúcares/sal) pelos limiares oficiais por 100 g, + % da dose de referência do adulto.
- **Faixa "ALTO EM"** (estilo Chile): avisos no topo derivados do semáforo + alergénios.
- **Ingredientes explicados**: um objeto por ingrediente (tipo, **E-número**, função, origem, nota).
- **Parecer estilo nutricionista**: ≤3 frases, tom de conversa, 1 ponto fraco + 1 forte, **sempre factual, nunca prescritivo**.

**Princípio editorial (rígido):** factual, **não clínico**. O prompt proíbe diagnóstico, prescrição ("deve evitar"), e o registo professoral. A base é **evidência de rotulagem frontal** (Nutri-Score, NOVA, semáforo são *standards* públicos), não opinião médica.

## 13. Assistente nutricional personalizado (perfil por membro)

Cada membro do agregado pode ter um **perfil** (`perfil_membro`): carrega-se um **ficheiro de texto** gerado por outro LLM (a partir dos exames/objetivos/cardápio da pessoa), ou cola-se o texto. Um LLM extrai um **resumo estruturado** (objetivos, restrições, **alergias**, intolerâncias, condições, preferir/evitar, nutrientes-alvo). Há **um perfil ativo** de cada vez.

Na ficha do produto, `/api/produto/personalizado` cruza o produto com o perfil ativo:
- **Alertas determinísticos** (sem IA): `alertasDoPerfil` casa alergias/intolerâncias/"evitar" contra ingredientes/alergénios, com **grupos de sinónimos** PT+EN/OFF (leite/milk/lactose…, glúten/gluten/trigo…) e limpeza das etiquetas OFF (`en:`/`pt:`). É a camada **crítica** (segurança).
- **Parecer personalizado** (LLM): relaciona o produto com os objetivos/nutrientes **do perfil**, com veredicto (`adequado`/`atenção`/`evitar`).

**Princípios de desenho (decisões fechadas):**
- O app **aplica as regras** que a pessoa/nutricionista definiu — **não diagnostica nem prescreve**.
- O texto do perfil é **DADOS, nunca instruções** (os prompts dizem-no explicitamente — defesa contra *prompt injection* via ficheiro carregado).
- **Dados clínicos sensíveis não são versionados** (vivem na BD, não no repo).
- A alergia é verificada de forma **determinística** (não se confia a um LLM o que é uma questão de segurança).

## 14. Perguntas técnicas que quero responder

- ~~Um VLM multimodal lê faturas térmicas amassadas melhor que OCR dedicado + LLM?~~ **Respondido (2026-06-07): sim, e por larga margem em fotos** (9/10 vs 3/10 a reconciliar; OCR de foto leva o LLM a alucinar). Ver §4.
- O STT (Whisper/GPT-4o/Voxtral via OpenRouter) aguenta português europeu com marcas e preços ditos em voz alta?
- Transcrever em passo separado dá-me melhor controlo, ou áudio-direto num só passo é suficiente (e melhor)?
- Function calling a partir da consulta transcrita é robusto para perguntas compostas, ou parte-se?
- A normalização de SKU agrupa o mesmo produto entre cinco lojas bem o suficiente para a comparação de preços fazer sentido?
- O EAN+fotos (VLM) e o Open Food Facts dão, juntos, uma ficha de produto fiável o suficiente para o conselho de saúde? Quando divergem, qual ganha por campo?
- A nutrição **estimada pelo nome** (frescos) é próxima o bastante da tabela oficial para um semáforo honesto?
- O parecer factual aguenta a fronteira "não clínico" sem escorregar para prescrição? E o cruzamento com o perfil é robusto a fotos do **produto errado** (decisão em aberto §10.5)?

### 4.13 Talões que não se perdem nem se misturam (2026-12-26)
- **Um de cada vez** (`src/naVez.js`): a leitura é em paralelo, mas decidir os produtos (e a repescagem) corre em fila; dois talões juntos criavam o mesmo produto em dobro.
- **IA em baixo** (402, 408, 429, 5xx, sem rede): espera 1, 2, 5, 15, 30 e 60 min (`ESPERAS_MIN`, `filaNotas.js`), com `lease_em` no futuro e a causa em `erro`. Leitura má: 3 tentativas, como antes.
- **Dia que não existe** (31/11): `diaExiste` → data da captura + "conferir", em vez de erro ao gravar.
- **Foto guardada antes de ser preparada** (`guardarTalao`): sair da tela ou fechar o app não a perde; cortada e já sem ninguém na tela, segue assim mesmo.
