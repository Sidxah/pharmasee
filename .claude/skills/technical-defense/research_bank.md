# Research bank for the technical defense (verified)

Built 2026-12-04 for START Hack League Zürich (Dec 4-6, 2026).
Stack being defended: deterministic rules engine **decides**, open LLM (Nebius) **only explains**, ElevenLabs voice agent **drives** the web UI, Lovable front-end.

Every paper below was checked against its abstract page or registry record (arXiv abstract page, Crossref DOI record and/or Semantic Scholar API) on 2026-12-04. Titles, first authors, years, venues and IDs come from those records, not from memory. 44 papers, 10 themes.

## How to use this bank

1. **Cite as inspiration, not as proof.** Write "Inspired by [key], which found X, we ..." and never "as shown by [key], our system ...".
2. **State the paper's finding** in one plain sentence (use the "One-line finding" column, which is a paraphrase; do not paste long quotes).
3. **Then state what WE measured on OUR data** (from DECISIONS.md): baseline vs. our system, number of cases, metric. If we did not measure it, say "not measured" or leave the claim out.
4. **Never claim we reproduced a paper's result.** "BloombergGPT shows domain models help on finance tasks; we did not train a model, we measured X with an off-the-shelf model" is fine. "Like BloombergGPT, our model is better at finance" is not.
5. One or two citations per design decision is enough. A juror will trust a short, exact citation more than a long list.
6. Keys in the tables match the BibTeX keys at the bottom (`\cite{key}` in defense.tex).

---

## Theme 1. LLMs hallucinate and are unreliable deciders (why a deterministic layer decides)

| Ref key | Paper | ID / DOI | One-line finding | How to use it in our defense |
|---|---|---|---|---|
| ji2023hallucination | *Survey of Hallucination in Natural Language Generation*. Ji, Z. et al., 2023, ACM Computing Surveys 55(12) | [arXiv:2202.03629](https://arxiv.org/abs/2202.03629), DOI [10.1145/3571730](https://doi.org/10.1145/3571730) | Text generators often produce content that is fluent but unsupported by or contradicts the source; this happens across tasks and has no general fix. | Justifies: the LLM never produces the decision; rules decide, LLM explains. |
| huang2025hallucination | *A Survey on Hallucination in Large Language Models: Principles, Taxonomy, Challenges, and Open Questions*. Huang, L. et al., 2025, ACM Transactions on Information Systems | [arXiv:2311.05232](https://arxiv.org/abs/2311.05232), DOI [10.1145/3703155](https://doi.org/10.1145/3703155) | LLM hallucinations come from data, training and decoding; factuality and faithfulness errors stay an open problem even with mitigations. | Justifies: we treat LLM output as untrusted text and check it against the rules engine output. |
| turpin2023unfaithful | *Language Models Don't Always Say What They Think: Unfaithful Explanations in Chain-of-Thought Prompting*. Turpin, M. et al., 2023, NeurIPS 2023 | [arXiv:2305.04388](https://arxiv.org/abs/2305.04388) | Chain-of-thought explanations can sound plausible while hiding the real cause of the answer: biasing features in the prompt changed the answers but were never mentioned in the explanation. | Justifies: the explanation is generated from the rule trace (what actually fired), not from the LLM's own reasoning. |
| xiong2024uncertainty | *Can LLMs Express Their Uncertainty? An Empirical Evaluation of Confidence Elicitation in LLMs*. Xiong, M. et al., 2024, ICLR 2024 | [arXiv:2306.13063](https://arxiv.org/abs/2306.13063) | When asked for a confidence, LLMs tend to be overconfident; elicitation tricks help but calibration stays imperfect. | Justifies: we do not use "LLM says it is 90% sure" as a gate; confidence comes from rule coverage / data checks. |

## Theme 2. Neuro-symbolic, hybrid rules + LLM, tool use and agents

| Ref key | Paper | ID / DOI | One-line finding | How to use it in our defense |
|---|---|---|---|---|
| karpas2022mrkl | *MRKL Systems: A modular, neuro-symbolic architecture that combines large language models, external knowledge sources and discrete reasoning*. Karpas, E. et al., 2022, arXiv | [arXiv:2205.00445](https://arxiv.org/abs/2205.00445) | Argues LLMs alone are weak at exact computation and fresh knowledge, and proposes routing to discrete symbolic modules (calculators, APIs, databases). | Justifies the overall architecture: symbolic module (rules engine) for exact decisions, LLM for language. |
| pan2023logiclm | *Logic-LM: Empowering Large Language Models with Symbolic Solvers for Faithful Logical Reasoning*. Pan, L. et al., 2023, Findings of EMNLP 2023 | [arXiv:2305.12295](https://arxiv.org/abs/2305.12295) | Letting the LLM only translate the problem into a symbolic form and handing inference to a deterministic solver beat prompting the LLM to reason by itself. | Justifies: "the LLM formulates/explains, a deterministic engine infers". |
| gao2023pal | *PAL: Program-aided Language Models*. Gao, L. et al., 2023, ICML 2023 | [arXiv:2211.10435](https://arxiv.org/abs/2211.10435) | Offloading the computation step to a Python interpreter (LLM writes code, interpreter runs it) outperformed chain-of-thought on math and symbolic reasoning. | Justifies: numbers in our answers come from code, not from the LLM. |
| yao2023react | *ReAct: Synergizing Reasoning and Acting in Language Models*. Yao, S. et al., 2023, ICLR 2023 | [arXiv:2210.03629](https://arxiv.org/abs/2210.03629) | Interleaving reasoning with tool actions (e.g., looking things up) reduced hallucination and error propagation compared with reasoning only. | Justifies: the voice agent calls tools (our API / rules engine) instead of answering from memory. |
| schick2023toolformer | *Toolformer: Language Models Can Teach Themselves to Use Tools*. Schick, T. et al., 2023, NeurIPS 2023 | [arXiv:2302.04761](https://arxiv.org/abs/2302.04761) | An LM trained to decide when to call APIs (calculator, search, calendar, ...) improved zero-shot performance; a small model with tools rivalled much larger ones. | Justifies: a small open model (Nebius) plus tools can be enough; we do not need the biggest model. |

## Theme 3. Retrieval-augmented generation and grounding in source data

| Ref key | Paper | ID / DOI | One-line finding | How to use it in our defense |
|---|---|---|---|---|
| lewis2020rag | *Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks*. Lewis, P. et al., 2020, NeurIPS 2020 | [arXiv:2005.11401](https://arxiv.org/abs/2005.11401) | Conditioning generation on retrieved documents gave more specific and more factual outputs than a parametric-only model. | Justifies: the LLM prompt contains the case data and rule outputs; it does not answer from its weights. |
| shuster2021retrieval | *Retrieval Augmentation Reduces Hallucination in Conversation*. Shuster, K. et al., 2021, Findings of EMNLP 2021 | [arXiv:2104.07567](https://arxiv.org/abs/2104.07567) | In dialogue, adding retrieval substantially reduced knowledge hallucination as judged by humans. | Justifies grounding for the conversational (voice) part specifically. |
| gao2023alce | *Enabling Large Language Models to Generate Text with Citations*. Gao, T. et al., 2023, EMNLP 2023 | [arXiv:2305.14627](https://arxiv.org/abs/2305.14627) | Benchmark for answers with citations: even strong models often make statements that their cited passages do not fully support. | Justifies: we show the source row / rule ID next to each explanation and check it, instead of trusting LLM citations. |
| liu2024lost | *Lost in the Middle: How Language Models Use Long Contexts*. Liu, N. F. et al., 2024, TACL 12 | [arXiv:2307.03172](https://arxiv.org/abs/2307.03172), DOI [10.1162/tacl_a_00638](https://doi.org/10.1162/tacl_a_00638) | Models use information at the start or end of a long context much better than information in the middle. | Justifies: we pass a short, structured context (decision + top reasons first), not the whole dataset. |

## Theme 4. Structured outputs / function calling; LLM-as-a-judge

| Ref key | Paper | ID / DOI | One-line finding | How to use it in our defense |
|---|---|---|---|---|
| willard2023guided | *Efficient Guided Generation for Large Language Models*. Willard, B. T. and Louf, R., 2023, arXiv | [arXiv:2307.09702](https://arxiv.org/abs/2307.09702) | Constraining decoding with a finite-state machine built from a regex/grammar guarantees syntactically valid output at low overhead. | Justifies: we enforce a JSON schema on LLM / tool-call output and validate it before the UI acts. |
| tam2024speak | *Let Me Speak Freely? A Study on the Impact of Format Restrictions on Performance of Large Language Models*. Tam, Z. R. et al., 2024, EMNLP 2024 | [arXiv:2408.02442](https://arxiv.org/abs/2408.02442) | Strict output-format constraints (e.g., JSON) can lower LLM reasoning quality. | Justifies: the LLM does no reasoning inside the strict format; the decision is already made by rules, so format constraints cost us nothing. |
| zheng2023judging | *Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena*. Zheng, L. et al., 2023, NeurIPS 2023 Datasets and Benchmarks | [arXiv:2306.05685](https://arxiv.org/abs/2306.05685) | A strong LLM judge agreed with human preferences about as often as humans agree with each other, but showed position, verbosity and self-enhancement biases. | Justifies using an LLM judge to score explanation quality at scale, plus a small human spot-check. |
| wang2024fair | *Large Language Models are not Fair Evaluators*. Wang, P. et al., 2024, ACL 2024 | [arXiv:2305.17926](https://arxiv.org/abs/2305.17926) | LLM judges are sensitive to the order in which candidates are shown; swapping the order can flip the verdict. | Justifies: in our LLM-judge eval we swap order / score one answer at a time and report it. |

## Theme 5. Explainable AI for decision support; trust and reliance

| Ref key | Paper | ID / DOI | One-line finding | How to use it in our defense |
|---|---|---|---|---|
| rudin2019stop | *Stop explaining black box machine learning models for high stakes decisions and use interpretable models instead*. Rudin, C., 2019, Nature Machine Intelligence 1(5) | DOI [10.1038/s42256-019-0048-x](https://doi.org/10.1038/s42256-019-0048-x), [arXiv:1811.10154](https://arxiv.org/abs/1811.10154) | For high-stakes decisions, post-hoc explanations of black boxes can be misleading; inherently interpretable models should be used instead. | Core justification: banks/insurers are high-stakes, so the decider is an interpretable rules engine. |
| ribeiro2016lime | *"Why Should I Trust You?": Explaining the Predictions of Any Classifier*. Ribeiro, M. T. et al., 2016, KDD 2016 | [arXiv:1602.04938](https://arxiv.org/abs/1602.04938), DOI [10.1145/2939672.2939778](https://doi.org/10.1145/2939672.2939778) | LIME explains single predictions with a local, interpretable surrogate; explanations helped people judge whether to trust a model. | Justifies per-case ("why this decision?") explanations rather than global model docs. |
| lundberg2017shap | *A Unified Approach to Interpreting Model Predictions*. Lundberg, S. and Lee, S.-I., 2017, NeurIPS 2017 | [arXiv:1705.07874](https://arxiv.org/abs/1705.07874) | SHAP unifies additive feature-attribution methods using Shapley values, with consistency guarantees. | Use only if we have an ML score: SHAP-style top-k contributions feed the LLM explanation. |
| amershi2019guidelines | *Guidelines for Human-AI Interaction*. Amershi, S. et al., 2019, CHI 2019 | DOI [10.1145/3290605.3300233](https://doi.org/10.1145/3290605.3300233) | 18 validated design guidelines, e.g., make clear what the system can do and how well, support easy correction, explain why the system acted. | Justifies UI choices: show confidence/limits, "why" panel, easy override by the human. |
| bansal2021whole | *Does the Whole Exceed its Parts? The Effect of AI Explanations on Complementary Team Performance*. Bansal, G. et al., 2021, CHI 2021 | [arXiv:2006.14779](https://arxiv.org/abs/2006.14779), DOI [10.1145/3411764.3445717](https://doi.org/10.1145/3411764.3445717) | Explanations made people accept AI recommendations more often, whether the AI was right or wrong, and did not improve team accuracy over showing confidence alone. | Caveat we own: explanations can cause over-reliance, so we pair them with escalation and visible uncertainty. |
| parasuraman1997automation | *Humans and Automation: Use, Misuse, Disuse, Abuse*. Parasuraman, R. and Riley, V., 1997, Human Factors 39(2) | DOI [10.1518/001872097778543886](https://doi.org/10.1518/001872097778543886) | Classic taxonomy: people over-rely (misuse) or under-use (disuse) automation when trust is not matched to its reliability. | Justifies: humans stay in charge of edge cases; we design against automation bias. |

## Theme 6. Human-in-the-loop, selective prediction, abstention, conformal prediction

| Ref key | Paper | ID / DOI | One-line finding | How to use it in our defense |
|---|---|---|---|---|
| geifman2017selective | *Selective Classification for Deep Neural Networks*. Geifman, Y. and El-Yaniv, R., 2017, NeurIPS 2017 | [arXiv:1705.08500](https://arxiv.org/abs/1705.08500) | Letting a model abstain on low-confidence inputs gives a controllable trade-off: lower error on the cases it keeps (risk vs. coverage). | Justifies our "escalate to human" gate; report risk-coverage on our data. |
| madras2018defer | *Predict Responsibly: Improving Fairness and Accuracy by Learning to Defer*. Madras, D. et al., 2018, NeurIPS 2018 | [arXiv:1711.06664](https://arxiv.org/abs/1711.06664) | A model that knows when to defer to a downstream human expert can make the combined system more accurate and fairer than the model alone. | Justifies: the system is judged as model + human, not model alone. |
| angelopoulos2021gentle | *A Gentle Introduction to Conformal Prediction and Distribution-Free Uncertainty Quantification*. Angelopoulos, A. N. and Bates, S., 2021, arXiv | [arXiv:2107.07511](https://arxiv.org/abs/2107.07511) | Conformal prediction wraps any model to give prediction sets with a guaranteed coverage rate, without distribution assumptions, using a small calibration set. | Optional: if we have a score, calibrate the escalation threshold on held-out cases. |
| ren2023robots | *Robots That Ask For Help: Uncertainty Alignment for Large Language Model Planners*. Ren, A. Z. et al., 2023, CoRL 2023 | [arXiv:2307.01928](https://arxiv.org/abs/2307.01928) | Using conformal prediction, an LLM planner asks a human for help only when uncertain, with a statistical success guarantee and fewer help requests. | Justifies the voice agent asking the user to confirm / clarify when uncertain, instead of guessing. |

## Theme 7. Security of LLM agents: prompt injection and guardrails for actions

| Ref key | Paper | ID / DOI | One-line finding | How to use it in our defense |
|---|---|---|---|---|
| greshake2023indirect | *Not What You've Signed Up For: Compromising Real-World LLM-Integrated Applications with Indirect Prompt Injection*. Greshake, K. et al., 2023, AISec '23 (ACM CCS workshop) | [arXiv:2302.12173](https://arxiv.org/abs/2302.12173), DOI [10.1145/3605764.3623985](https://doi.org/10.1145/3605764.3623985) | Instructions hidden in data the LLM reads (web pages, documents) can hijack LLM-integrated apps, e.g., to leak data or trigger actions. | Justifies: customer/case text is data only; it can never change the decision because the rules engine decides. |
| debenedetti2024agentdojo | *AgentDojo: A Dynamic Environment to Evaluate Prompt Injection Attacks and Defenses for LLM Agents*. Debenedetti, E. et al., 2024, NeurIPS 2024 Datasets and Benchmarks | [arXiv:2406.13352](https://arxiv.org/abs/2406.13352) | Benchmark of realistic tool-using agent tasks with injection attacks; attacks succeed against current agents and existing defenses are only partial. | Justifies: we do not rely on "the model will ignore injections"; we restrict what the agent can do. |
| debenedetti2026camel | *Defeating Prompt Injections by Design*. Debenedetti, E. et al., 2026, IEEE SaTML 2026 | [arXiv:2503.18813](https://arxiv.org/abs/2503.18813), DOI [10.1109/SaTML68715.2026.00040](https://doi.org/10.1109/SaTML68715.2026.00040) | CaMeL puts a deterministic system layer around the LLM that fixes control flow from the trusted query and enforces policies, so untrusted data cannot change which actions run. | Strongest support for "deterministic layer decides + allow-list of UI actions". |
| beurerkellner2025patterns | *Design Patterns for Securing LLM Agents against Prompt Injections*. Beurer-Kellner, L. et al., 2025, arXiv | [arXiv:2506.08837](https://arxiv.org/abs/2506.08837) | Proposes agent design patterns (e.g., action-selector, plan-then-execute, dual LLM) that limit what untrusted input can trigger, trading some flexibility for security. | Justifies: the voice agent only selects from a fixed set of UI actions (action-selector pattern). |

## Theme 8. Voice and conversational interfaces, multimodality, turn-taking latency

| Ref key | Paper | ID / DOI | One-line finding | How to use it in our defense |
|---|---|---|---|---|
| stivers2009turntaking | *Universals and cultural variation in turn-taking in conversation*. Stivers, T. et al., 2009, PNAS 106(26) | DOI [10.1073/pnas.0903616106](https://doi.org/10.1073/pnas.0903616106) | Across 10 languages, people minimise silence between turns; typical gaps are a fraction of a second. | Justifies our latency budget: measure time-to-first-audio and aim to keep it short. |
| skantze2021turntaking | *Turn-taking in Conversational Systems and Human-Robot Interaction: A Review*. Skantze, G., 2021, Computer Speech & Language 67 | DOI [10.1016/j.csl.2020.101178](https://doi.org/10.1016/j.csl.2020.101178) | Reviews how dialogue systems detect and predict turn ends; simple silence thresholds cause slow or interrupting behaviour. | Justifies relying on the voice platform's turn-taking and measuring interruptions / response delay. |
| oviatt1999myths | *Ten myths of multimodal interaction*. Oviatt, S., 1999, Communications of the ACM 42(11) | DOI [10.1145/319382.319398](https://doi.org/10.1145/319382.319398) | Modalities complement rather than duplicate each other; combining them can reduce errors, but users do not always use them together. | Justifies voice + visual UI together (voice drives, screen shows the evidence), with all actions also clickable. |
| luger2016badpa | *"Like Having a Really Bad PA": The Gulf between User Expectation and Experience of Conversational Agents*. Luger, E. and Sellen, A., 2016, CHI 2016 | DOI [10.1145/2858036.2858288](https://doi.org/10.1145/2858036.2858288) | Users' expectations of conversational agents far exceed what they deliver, and the agents give poor feedback about what they can do. | Justifies: the agent states its scope up front and the UI shows what it just did. |

## Theme 9. Domain: finance NLP/LLMs, fraud/anomaly detection, building/HVAC fault detection

| Ref key | Paper | ID / DOI | One-line finding | How to use it in our defense |
|---|---|---|---|---|
| araci2019finbert | *FinBERT: Financial Sentiment Analysis with Pre-trained Language Models*. Araci, D., 2019, arXiv (MSc thesis, Univ. of Amsterdam) | [arXiv:1908.10063](https://arxiv.org/abs/1908.10063) | Further pre-training BERT on financial text improved financial sentiment classification over prior methods. | Context: domain language matters; we keep finance vocabulary in templates/glossary rather than hoping a general LLM gets it right. |
| wu2023bloomberggpt | *BloombergGPT: A Large Language Model for Finance*. Wu, S. et al., 2023, arXiv | [arXiv:2303.17564](https://arxiv.org/abs/2303.17564) | A 50B model trained on mixed financial and general data beat similar-sized models on financial tasks while staying competitive on general ones. | Context: we chose not to train a domain model (hackathon scope); domain knowledge lives in the rules. |
| niszczota2023financially | *GPT has become financially literate: Insights from financial literacy tests of GPT and a preliminary test of how people use it as a source of advice*. Niszczota, P. and Abbas, S., 2023, Finance Research Letters 58 | DOI [10.1016/j.frl.2023.104333](https://doi.org/10.1016/j.frl.2023.104333) | GPT models score highly on financial-literacy tests and lay people are willing to rely on them for advice. | Risk argument: people will trust an LLM's financial talk, so the LLM must not be the one deciding. |
| liu2008isolation | *Isolation Forest*. Liu, F. T. et al., 2008, IEEE ICDM 2008 | DOI [10.1109/ICDM.2008.17](https://doi.org/10.1109/ICDM.2008.17) | Anomalies are isolated in fewer random splits than normal points, which gives a fast, low-memory detector without distance or density estimates. | Justifies a cheap unsupervised anomaly score as an extra signal feeding the rules. |
| dalpozzolo2018fraud | *Credit Card Fraud Detection: A Realistic Modeling and a Novel Learning Strategy*. Dal Pozzolo, A. et al., 2018, IEEE TNNLS 29(8) | DOI [10.1109/TNNLS.2017.2736643](https://doi.org/10.1109/TNNLS.2017.2736643) | Real fraud detection faces class imbalance, concept drift and delayed labels; investigators can only check a few alerts, so precision of top alerts is what matters. | Justifies our metric choice (precision of flagged cases / alert budget) over plain accuracy. |
| katipamula2005fdd | *Methods for Fault Detection, Diagnostics, and Prognostics for Building Systems - A Review, Part I*. Katipamula, S. and Brambley, M. R., 2005, HVAC&R Research 11(1) | DOI [10.1080/10789669.2005.10391123](https://doi.org/10.1080/10789669.2005.10391123) | Reviews building fault-detection methods (model-based, rule-based, data-driven); rule-based methods are simple and transparent and widely used in practice. | Justifies rules-first fault detection for building/HVAC cases. |
| schmidl2022timeseries | *Anomaly detection in time series: a comprehensive evaluation*. Schmidl, S. et al., 2022, Proceedings of the VLDB Endowment 15(9) | DOI [10.14778/3538598.3538602](https://doi.org/10.14778/3538598.3538602) | Large benchmark of time-series anomaly detectors: no single algorithm wins everywhere, and simple methods are often competitive. | Justifies starting from simple detectors (thresholds, rolling stats) and comparing against them. |

## Theme 10. Evaluation methodology: baselines and ablations

| Ref key | Paper | ID / DOI | One-line finding | How to use it in our defense |
|---|---|---|---|---|
| lipton2019troubling | *Troubling Trends in Machine Learning Scholarship*. Lipton, Z. C. and Steinhardt, J., 2019, ACM Queue 17(1) (first presented at ICML 2018 Debates) | [arXiv:1807.03341](https://arxiv.org/abs/1807.03341), DOI [10.1145/3317287.3328534](https://doi.org/10.1145/3317287.3328534) | Criticises papers that do not identify where gains come from (no ablations), and that mix speculation with explanation. | Justifies our ablation table: rules only vs. rules + LLM vs. LLM only, and naming the source of each gain. |
| wu2021flawed | *Current Time Series Anomaly Detection Benchmarks are Flawed and are Creating the Illusion of Progress*. Wu, R. and Keogh, E. J., 2021, IEEE TKDE | [arXiv:2009.13807](https://arxiv.org/abs/2009.13807), DOI [10.1109/TKDE.2021.3112126](https://doi.org/10.1109/TKDE.2021.3112126) | Many popular benchmark anomalies can be found with trivial one-line methods, so claimed progress can be an illusion. | Justifies always reporting a naive baseline (e.g., threshold or "always LLM") next to our result. |

---

## BibTeX

```bibtex
% ---------- Theme 1 ----------
@article{ji2023hallucination,
  title   = {Survey of Hallucination in Natural Language Generation},
  author  = {Ji, Ziwei and Lee, Nayeon and Frieske, Rita and others},
  journal = {ACM Computing Surveys},
  volume  = {55},
  number  = {12},
  pages   = {1--38},
  year    = {2023},
  doi     = {10.1145/3571730},
  eprint  = {2202.03629},
  archivePrefix = {arXiv}
}

@article{huang2025hallucination,
  title   = {A Survey on Hallucination in Large Language Models: Principles, Taxonomy, Challenges, and Open Questions},
  author  = {Huang, Lei and Yu, Weijiang and Ma, Weitao and others},
  journal = {ACM Transactions on Information Systems},
  year    = {2025},
  doi     = {10.1145/3703155},
  eprint  = {2311.05232},
  archivePrefix = {arXiv}
}

@inproceedings{turpin2023unfaithful,
  title     = {Language Models Don't Always Say What They Think: Unfaithful Explanations in Chain-of-Thought Prompting},
  author    = {Turpin, Miles and Michael, Julian and Perez, Ethan and Bowman, Samuel R.},
  booktitle = {Advances in Neural Information Processing Systems (NeurIPS)},
  year      = {2023},
  eprint    = {2305.04388},
  archivePrefix = {arXiv}
}

@inproceedings{xiong2024uncertainty,
  title     = {Can {LLMs} Express Their Uncertainty? An Empirical Evaluation of Confidence Elicitation in {LLMs}},
  author    = {Xiong, Miao and Hu, Zhiyuan and Lu, Xinyang and others},
  booktitle = {International Conference on Learning Representations (ICLR)},
  year      = {2024},
  eprint    = {2306.13063},
  archivePrefix = {arXiv}
}

% ---------- Theme 2 ----------
@misc{karpas2022mrkl,
  title   = {{MRKL} Systems: A modular, neuro-symbolic architecture that combines large language models, external knowledge sources and discrete reasoning},
  author  = {Karpas, Ehud and Abend, Omri and Belinkov, Yonatan and others},
  year    = {2022},
  eprint  = {2205.00445},
  archivePrefix = {arXiv}
}

@inproceedings{pan2023logiclm,
  title     = {Logic-{LM}: Empowering Large Language Models with Symbolic Solvers for Faithful Logical Reasoning},
  author    = {Pan, Liangming and Albalak, Alon and Wang, Xinyi and Wang, William Yang},
  booktitle = {Findings of the Association for Computational Linguistics: EMNLP 2023},
  year      = {2023},
  eprint    = {2305.12295},
  archivePrefix = {arXiv}
}

@inproceedings{gao2023pal,
  title     = {{PAL}: Program-aided Language Models},
  author    = {Gao, Luyu and Madaan, Aman and Zhou, Shuyan and others},
  booktitle = {International Conference on Machine Learning (ICML)},
  year      = {2023},
  eprint    = {2211.10435},
  archivePrefix = {arXiv}
}

@inproceedings{yao2023react,
  title     = {{ReAct}: Synergizing Reasoning and Acting in Language Models},
  author    = {Yao, Shunyu and Zhao, Jeffrey and Yu, Dian and others},
  booktitle = {International Conference on Learning Representations (ICLR)},
  year      = {2023},
  eprint    = {2210.03629},
  archivePrefix = {arXiv}
}

@inproceedings{schick2023toolformer,
  title     = {Toolformer: Language Models Can Teach Themselves to Use Tools},
  author    = {Schick, Timo and Dwivedi-Yu, Jane and Dess{\`i}, Roberto and others},
  booktitle = {Advances in Neural Information Processing Systems (NeurIPS)},
  year      = {2023},
  eprint    = {2302.04761},
  archivePrefix = {arXiv}
}

% ---------- Theme 3 ----------
@inproceedings{lewis2020rag,
  title     = {Retrieval-Augmented Generation for Knowledge-Intensive {NLP} Tasks},
  author    = {Lewis, Patrick and Perez, Ethan and Piktus, Aleksandra and others},
  booktitle = {Advances in Neural Information Processing Systems (NeurIPS)},
  year      = {2020},
  eprint    = {2005.11401},
  archivePrefix = {arXiv}
}

@inproceedings{shuster2021retrieval,
  title     = {Retrieval Augmentation Reduces Hallucination in Conversation},
  author    = {Shuster, Kurt and Poff, Spencer and Chen, Moya and Kiela, Douwe and Weston, Jason},
  booktitle = {Findings of the Association for Computational Linguistics: EMNLP 2021},
  year      = {2021},
  eprint    = {2104.07567},
  archivePrefix = {arXiv}
}

@inproceedings{gao2023alce,
  title     = {Enabling Large Language Models to Generate Text with Citations},
  author    = {Gao, Tianyu and Yen, Howard and Yu, Jiatong and Chen, Danqi},
  booktitle = {Proceedings of the 2023 Conference on Empirical Methods in Natural Language Processing (EMNLP)},
  year      = {2023},
  eprint    = {2305.14627},
  archivePrefix = {arXiv}
}

@article{liu2024lost,
  title   = {Lost in the Middle: How Language Models Use Long Contexts},
  author  = {Liu, Nelson F. and Lin, Kevin and Hewitt, John and others},
  journal = {Transactions of the Association for Computational Linguistics},
  volume  = {12},
  pages   = {157--173},
  year    = {2024},
  doi     = {10.1162/tacl_a_00638},
  eprint  = {2307.03172},
  archivePrefix = {arXiv}
}

% ---------- Theme 4 ----------
@misc{willard2023guided,
  title   = {Efficient Guided Generation for Large Language Models},
  author  = {Willard, Brandon T. and Louf, R{\'e}mi},
  year    = {2023},
  eprint  = {2307.09702},
  archivePrefix = {arXiv}
}

@inproceedings{tam2024speak,
  title     = {Let Me Speak Freely? A Study on the Impact of Format Restrictions on Performance of Large Language Models},
  author    = {Tam, Zhi Rui and Wu, Cheng-Kuang and Tsai, Yi-Lin and others},
  booktitle = {Proceedings of the 2024 Conference on Empirical Methods in Natural Language Processing (EMNLP)},
  year      = {2024},
  eprint    = {2408.02442},
  archivePrefix = {arXiv}
}

@inproceedings{zheng2023judging,
  title     = {Judging {LLM}-as-a-Judge with {MT-Bench} and {Chatbot Arena}},
  author    = {Zheng, Lianmin and Chiang, Wei-Lin and Sheng, Ying and others},
  booktitle = {Advances in Neural Information Processing Systems (NeurIPS), Datasets and Benchmarks Track},
  year      = {2023},
  eprint    = {2306.05685},
  archivePrefix = {arXiv}
}

@inproceedings{wang2024fair,
  title     = {Large Language Models are not Fair Evaluators},
  author    = {Wang, Peiyi and Li, Lei and Chen, Liang and others},
  booktitle = {Proceedings of the 62nd Annual Meeting of the Association for Computational Linguistics (ACL)},
  year      = {2024},
  eprint    = {2305.17926},
  archivePrefix = {arXiv}
}

% ---------- Theme 5 ----------
@article{rudin2019stop,
  title   = {Stop explaining black box machine learning models for high stakes decisions and use interpretable models instead},
  author  = {Rudin, Cynthia},
  journal = {Nature Machine Intelligence},
  volume  = {1},
  number  = {5},
  pages   = {206--215},
  year    = {2019},
  doi     = {10.1038/s42256-019-0048-x}
}

@inproceedings{ribeiro2016lime,
  title     = {"Why Should {I} Trust You?": Explaining the Predictions of Any Classifier},
  author    = {Ribeiro, Marco Tulio and Singh, Sameer and Guestrin, Carlos},
  booktitle = {Proceedings of the 22nd ACM SIGKDD International Conference on Knowledge Discovery and Data Mining},
  pages     = {1135--1144},
  year      = {2016},
  doi       = {10.1145/2939672.2939778}
}

@inproceedings{lundberg2017shap,
  title     = {A Unified Approach to Interpreting Model Predictions},
  author    = {Lundberg, Scott and Lee, Su-In},
  booktitle = {Advances in Neural Information Processing Systems (NeurIPS)},
  year      = {2017},
  eprint    = {1705.07874},
  archivePrefix = {arXiv}
}

@inproceedings{amershi2019guidelines,
  title     = {Guidelines for Human-{AI} Interaction},
  author    = {Amershi, Saleema and others},
  booktitle = {Proceedings of the 2019 CHI Conference on Human Factors in Computing Systems},
  pages     = {1--13},
  year      = {2019},
  doi       = {10.1145/3290605.3300233}
}

@inproceedings{bansal2021whole,
  title     = {Does the Whole Exceed its Parts? The Effect of {AI} Explanations on Complementary Team Performance},
  author    = {Bansal, Gagan and Wu, Tongshuang and Zhou, Joyce and others},
  booktitle = {Proceedings of the 2021 CHI Conference on Human Factors in Computing Systems},
  pages     = {1--16},
  year      = {2021},
  doi       = {10.1145/3411764.3445717}
}

@article{parasuraman1997automation,
  title   = {Humans and Automation: Use, Misuse, Disuse, Abuse},
  author  = {Parasuraman, Raja and Riley, Victor},
  journal = {Human Factors},
  volume  = {39},
  number  = {2},
  pages   = {230--253},
  year    = {1997},
  doi     = {10.1518/001872097778543886}
}

% ---------- Theme 6 ----------
@inproceedings{geifman2017selective,
  title     = {Selective Classification for Deep Neural Networks},
  author    = {Geifman, Yonatan and El-Yaniv, Ran},
  booktitle = {Advances in Neural Information Processing Systems (NeurIPS)},
  year      = {2017},
  eprint    = {1705.08500},
  archivePrefix = {arXiv}
}

@inproceedings{madras2018defer,
  title     = {Predict Responsibly: Improving Fairness and Accuracy by Learning to Defer},
  author    = {Madras, David and Pitassi, Toniann and Zemel, Richard},
  booktitle = {Advances in Neural Information Processing Systems (NeurIPS)},
  year      = {2018},
  eprint    = {1711.06664},
  archivePrefix = {arXiv}
}

@misc{angelopoulos2021gentle,
  title   = {A Gentle Introduction to Conformal Prediction and Distribution-Free Uncertainty Quantification},
  author  = {Angelopoulos, Anastasios N. and Bates, Stephen},
  year    = {2021},
  eprint  = {2107.07511},
  archivePrefix = {arXiv}
}

@inproceedings{ren2023robots,
  title     = {Robots That Ask For Help: Uncertainty Alignment for Large Language Model Planners},
  author    = {Ren, Allen Z. and Dixit, Anushri and Bodrova, Alexandra and others},
  booktitle = {Conference on Robot Learning (CoRL)},
  year      = {2023},
  eprint    = {2307.01928},
  archivePrefix = {arXiv}
}

% ---------- Theme 7 ----------
@inproceedings{greshake2023indirect,
  title     = {Not What You've Signed Up For: Compromising Real-World {LLM}-Integrated Applications with Indirect Prompt Injection},
  author    = {Greshake, Kai and Abdelnabi, Sahar and Mishra, Shailesh and others},
  booktitle = {Proceedings of the 16th ACM Workshop on Artificial Intelligence and Security (AISec)},
  pages     = {79--90},
  year      = {2023},
  doi       = {10.1145/3605764.3623985}
}

@inproceedings{debenedetti2024agentdojo,
  title     = {{AgentDojo}: A Dynamic Environment to Evaluate Prompt Injection Attacks and Defenses for {LLM} Agents},
  author    = {Debenedetti, Edoardo and Zhang, Jie and Balunovi{\'c}, Mislav and others},
  booktitle = {Advances in Neural Information Processing Systems (NeurIPS), Datasets and Benchmarks Track},
  year      = {2024},
  eprint    = {2406.13352},
  archivePrefix = {arXiv}
}

@inproceedings{debenedetti2026camel,
  title     = {Defeating Prompt Injections by Design},
  author    = {Debenedetti, Edoardo and Shumailov, Ilia and Fan, Tianqi and others},
  booktitle = {2026 IEEE Conference on Secure and Trustworthy Machine Learning (SaTML)},
  pages     = {587--618},
  year      = {2026},
  doi       = {10.1109/SaTML68715.2026.00040},
  eprint    = {2503.18813},
  archivePrefix = {arXiv}
}

@misc{beurerkellner2025patterns,
  title   = {Design Patterns for Securing {LLM} Agents against Prompt Injections},
  author  = {Beurer-Kellner, Luca and Buesser, Beat and Cre{\c{t}}u, Ana-Maria and others},
  year    = {2025},
  eprint  = {2506.08837},
  archivePrefix = {arXiv}
}

% ---------- Theme 8 ----------
@article{stivers2009turntaking,
  title   = {Universals and cultural variation in turn-taking in conversation},
  author  = {Stivers, Tanya and others},
  journal = {Proceedings of the National Academy of Sciences},
  volume  = {106},
  number  = {26},
  pages   = {10587--10592},
  year    = {2009},
  doi     = {10.1073/pnas.0903616106}
}

@article{skantze2021turntaking,
  title   = {Turn-taking in Conversational Systems and Human-Robot Interaction: A Review},
  author  = {Skantze, Gabriel},
  journal = {Computer Speech \& Language},
  volume  = {67},
  pages   = {101178},
  year    = {2021},
  doi     = {10.1016/j.csl.2020.101178}
}

@article{oviatt1999myths,
  title   = {Ten myths of multimodal interaction},
  author  = {Oviatt, Sharon},
  journal = {Communications of the ACM},
  volume  = {42},
  number  = {11},
  pages   = {74--81},
  year    = {1999},
  doi     = {10.1145/319382.319398}
}

@inproceedings{luger2016badpa,
  title     = {"Like Having a Really Bad {PA}": The Gulf between User Expectation and Experience of Conversational Agents},
  author    = {Luger, Ewa and Sellen, Abigail},
  booktitle = {Proceedings of the 2016 CHI Conference on Human Factors in Computing Systems},
  pages     = {5286--5297},
  year      = {2016},
  doi       = {10.1145/2858036.2858288}
}

% ---------- Theme 9 ----------
@misc{araci2019finbert,
  title   = {{FinBERT}: Financial Sentiment Analysis with Pre-trained Language Models},
  author  = {Araci, Dogu},
  year    = {2019},
  eprint  = {1908.10063},
  archivePrefix = {arXiv}
}

@misc{wu2023bloomberggpt,
  title   = {{BloombergGPT}: A Large Language Model for Finance},
  author  = {Wu, Shijie and Irsoy, Ozan and Lu, Steven and others},
  year    = {2023},
  eprint  = {2303.17564},
  archivePrefix = {arXiv}
}

@article{niszczota2023financially,
  title   = {{GPT} has become financially literate: Insights from financial literacy tests of {GPT} and a preliminary test of how people use it as a source of advice},
  author  = {Niszczota, Pawe{\l} and Abbas, Sami},
  journal = {Finance Research Letters},
  volume  = {58},
  pages   = {104333},
  year    = {2023},
  doi     = {10.1016/j.frl.2023.104333}
}

@inproceedings{liu2008isolation,
  title     = {Isolation Forest},
  author    = {Liu, Fei Tony and Ting, Kai Ming and Zhou, Zhi-Hua},
  booktitle = {2008 Eighth IEEE International Conference on Data Mining (ICDM)},
  pages     = {413--422},
  year      = {2008},
  doi       = {10.1109/ICDM.2008.17}
}

@article{dalpozzolo2018fraud,
  title   = {Credit Card Fraud Detection: A Realistic Modeling and a Novel Learning Strategy},
  author  = {Dal Pozzolo, Andrea and others},
  journal = {IEEE Transactions on Neural Networks and Learning Systems},
  volume  = {29},
  number  = {8},
  pages   = {3784--3797},
  year    = {2018},
  doi     = {10.1109/TNNLS.2017.2736643}
}

@article{katipamula2005fdd,
  title   = {Methods for Fault Detection, Diagnostics, and Prognostics for Building Systems---A Review, Part {I}},
  author  = {Katipamula, Srinivas and Brambley, Michael R.},
  journal = {HVAC\&R Research},
  volume  = {11},
  number  = {1},
  pages   = {3--25},
  year    = {2005},
  doi     = {10.1080/10789669.2005.10391123}
}

@article{schmidl2022timeseries,
  title   = {Anomaly detection in time series: a comprehensive evaluation},
  author  = {Schmidl, Sebastian and Wenig, Phillip and Papenbrock, Thorsten},
  journal = {Proceedings of the VLDB Endowment},
  volume  = {15},
  number  = {9},
  pages   = {1779--1797},
  year    = {2022},
  doi     = {10.14778/3538598.3538602}
}

% ---------- Theme 10 ----------
@article{lipton2019troubling,
  title   = {Troubling Trends in Machine Learning Scholarship},
  author  = {Lipton, Zachary C. and Steinhardt, Jacob},
  journal = {ACM Queue},
  volume  = {17},
  number  = {1},
  pages   = {45--77},
  year    = {2019},
  doi     = {10.1145/3317287.3328534},
  eprint  = {1807.03341},
  archivePrefix = {arXiv}
}

@article{wu2021flawed,
  title   = {Current Time Series Anomaly Detection Benchmarks are Flawed and are Creating the Illusion of Progress},
  author  = {Wu, Renjie and Keogh, Eamonn J.},
  journal = {IEEE Transactions on Knowledge and Data Engineering},
  year    = {2021},
  doi     = {10.1109/TKDE.2021.3112126},
  eprint  = {2009.13807},
  archivePrefix = {arXiv}
}
```

Notes on BibTeX: "and others" renders as "et al."; only the authors confirmed from the arXiv API / Crossref records are named. Venue strings for arXiv-first papers come from the arXiv comments field and the Semantic Scholar venue field.

---

## Verification log

Fetched on 2026-12-04. arXiv abstract pages were read for title (`citation_title`), first author and date; Crossref records (`https://api.crossref.org/works/<DOI>`) for DOI-registered papers; the Semantic Scholar batch API (`https://api.semanticscholar.org/graph/v1/paper/batch`) and the arXiv API (`https://export.arxiv.org/api/query?id_list=...`) to cross-check venues, DOIs and author lists.

| Ref key | URL(s) fetched |
|---|---|
| ji2023hallucination | https://arxiv.org/abs/2202.03629 ; https://api.crossref.org/works/10.1145/3571730 |
| huang2025hallucination | https://arxiv.org/abs/2311.05232 ; https://api.crossref.org/works/10.1145/3703155 |
| turpin2023unfaithful | https://arxiv.org/abs/2305.04388 |
| xiong2024uncertainty | https://arxiv.org/abs/2306.13063 |
| karpas2022mrkl | https://arxiv.org/abs/2205.00445 |
| pan2023logiclm | https://arxiv.org/abs/2305.12295 |
| gao2023pal | https://arxiv.org/abs/2211.10435 |
| yao2023react | https://arxiv.org/abs/2210.03629 |
| schick2023toolformer | https://arxiv.org/abs/2302.04761 |
| lewis2020rag | https://arxiv.org/abs/2005.11401 |
| shuster2021retrieval | https://arxiv.org/abs/2104.07567 |
| gao2023alce | https://arxiv.org/abs/2305.14627 |
| liu2024lost | https://arxiv.org/abs/2307.03172 ; https://api.crossref.org/works/10.1162/tacl_a_00638 |
| willard2023guided | https://arxiv.org/abs/2307.09702 |
| tam2024speak | https://arxiv.org/abs/2408.02442 |
| zheng2023judging | https://arxiv.org/abs/2306.05685 |
| wang2024fair | https://arxiv.org/abs/2305.17926 ; Semantic Scholar batch (ARXIV:2305.17926) |
| rudin2019stop | https://arxiv.org/abs/1811.10154 ; https://api.crossref.org/works/10.1038/s42256-019-0048-x |
| ribeiro2016lime | https://arxiv.org/abs/1602.04938 ; https://api.crossref.org/works/10.1145/2939672.2939778 |
| lundberg2017shap | https://arxiv.org/abs/1705.07874 |
| amershi2019guidelines | https://api.crossref.org/works/10.1145/3290605.3300233 |
| bansal2021whole | https://arxiv.org/abs/2006.14779 ; https://api.crossref.org/works/10.1145/3411764.3445717 |
| parasuraman1997automation | https://api.crossref.org/works/10.1518/001872097778543886 |
| geifman2017selective | https://arxiv.org/abs/1705.08500 |
| madras2018defer | https://arxiv.org/abs/1711.06664 |
| angelopoulos2021gentle | https://arxiv.org/abs/2107.07511 |
| ren2023robots | https://arxiv.org/abs/2307.01928 |
| greshake2023indirect | https://arxiv.org/abs/2302.12173 ; https://api.crossref.org/works/10.1145/3605764.3623985 |
| debenedetti2024agentdojo | https://arxiv.org/abs/2406.13352 |
| debenedetti2026camel | https://arxiv.org/abs/2503.18813 ; https://api.crossref.org/works/10.1109/SaTML68715.2026.00040 |
| beurerkellner2025patterns | https://arxiv.org/abs/2506.08837 |
| stivers2009turntaking | https://api.crossref.org/works/10.1073/pnas.0903616106 |
| skantze2021turntaking | https://api.crossref.org/works/10.1016/j.csl.2020.101178 |
| oviatt1999myths | https://api.crossref.org/works/10.1145/319382.319398 |
| luger2016badpa | https://api.crossref.org/works/10.1145/2858036.2858288 |
| araci2019finbert | https://arxiv.org/abs/1908.10063 |
| wu2023bloomberggpt | https://arxiv.org/abs/2303.17564 |
| niszczota2023financially | https://api.crossref.org/works/10.1016/j.frl.2023.104333 |
| liu2008isolation | https://api.crossref.org/works/10.1109/ICDM.2008.17 |
| dalpozzolo2018fraud | https://api.crossref.org/works/10.1109/TNNLS.2017.2736643 |
| katipamula2005fdd | https://api.crossref.org/works/10.1080/10789669.2005.10391123 |
| schmidl2022timeseries | https://api.crossref.org/works/10.14778/3538598.3538602 |
| lipton2019troubling | https://arxiv.org/abs/1807.03341 ; https://api.crossref.org/works/10.1145/3317287.3328534 |
| wu2021flawed | https://arxiv.org/abs/2009.13807 ; https://api.crossref.org/works/10.1109/TKDE.2021.3112126 |

### Verified but left out (to keep the list near 40; can be added back)

All verified the same way: Lanham et al. 2023 *Measuring Faithfulness in Chain-of-Thought Reasoning* (arXiv:2307.13702); Kadavath et al. 2022 *Language Models (Mostly) Know What They Know* (arXiv:2207.05221); Guo et al. 2017 *On Calibration of Modern Neural Networks* (arXiv:1706.04599, ICML 2017); Maynez et al. 2020 *On Faithfulness and Factuality in Abstractive Summarization* (arXiv:2005.00661, ACL 2020); Gao, Y. et al. 2023 *Retrieval-Augmented Generation for Large Language Models: A Survey* (arXiv:2312.10997); Rashkin et al. *Measuring Attribution in Natural Language Generation Models* (arXiv:2112.12870, Computational Linguistics 2023, DOI 10.1162/coli_a_00486); Liu, Y. et al. 2023 *G-Eval* (arXiv:2303.16634, EMNLP 2023); Patil et al. *Gorilla* (arXiv:2305.15334); Qin et al. *ToolLLM* (arXiv:2307.16789, ICLR 2024); Geng et al. 2025 *JSONSchemaBench* (arXiv:2501.10868); Doshi-Velez & Kim 2017 (arXiv:1702.08608); Bucinca et al. 2021 *To Trust or to Think* (arXiv:2102.09692, DOI 10.1145/3449287); Lee & See 2004 *Trust in Automation: Designing for Appropriate Reliance* (DOI 10.1518/hfes.46.1.50_30392); Chow 1970 *On optimum recognition error and reject tradeoff* (DOI 10.1109/TIT.1970.1054406); Mozannar & Sontag 2020 (arXiv:2006.01862, ICML 2020); Kamath et al. 2020 *Selective Question Answering under Domain Shift* (arXiv:2006.09462, ACL 2020); Kumar et al. 2023 *Conformal Prediction with LLMs for Multi-Choice QA* (arXiv:2305.18404); Perez & Ribeiro 2022 *Ignore Previous Prompt* (arXiv:2211.09527); Inan et al. 2023 *Llama Guard* (arXiv:2312.06674); Zhan et al. 2024 *InjecAgent* (arXiv:2403.02691, Findings ACL 2024); Rebedea et al. 2023 *NeMo Guardrails* (arXiv:2310.10501, EMNLP 2023 demo); Wallace et al. 2024 *The Instruction Hierarchy* (arXiv:2404.13208); Defossez et al. 2024 *Moshi* (arXiv:2410.00037); Levinson & Torreira 2015 (DOI 10.3389/fpsyg.2015.00731); Porcheron et al. 2018 *Voice Interfaces in Everyday Life* (DOI 10.1145/3173574.3174214); Cowan et al. 2017 (DOI 10.1145/3098279.3098539); Li, Y. et al. 2023 *Large Language Models in Finance: A Survey* (arXiv:2311.10723, ICAIF 2023); Chandola et al. 2009 *Anomaly detection: A survey* (DOI 10.1145/1541880.1541882); Malhotra et al. 2016 (arXiv:1607.00148); Hundman et al. 2018 (arXiv:1802.04431, KDD 2018); Yu et al. 2014 *A review of fault detection and diagnosis methodologies on air-handling units* (DOI 10.1016/j.enbuild.2014.06.042); Dodge et al. 2019 *Show Your Work* (arXiv:1909.03004, EMNLP 2019); Kapoor & Narayanan 2023 *Leakage and the reproducibility crisis in ML-based science* (DOI 10.1016/j.patter.2023.100804).
