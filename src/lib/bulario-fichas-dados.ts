import type { EspecieBulario } from "./bulario";

export type FichaDocumental = {
  produto: string;
  fonte: string;
  registro: string;
  status: "documentado" | "parcial";
  indicacao: string;
  via: string;
  frequencia: string;
  posologia: string;
  apresentacoes: string;
  interacoes: string;
  contraindicacoes: string;
};

// Resumos documentais vinculados a produto, espécie e fonte primária.
// Registro impresso não confirma vigência. Avaliação clínica independente pendente.
export const FICHAS_DOCUMENTAIS: Record<
  string,
  Partial<Record<EspecieBulario, FichaDocumental>>
> = {
  "flamavet-caes": {
    Canina: {
      produto: "Flamavet oral",
      fonte: "https://www.uniaoquimica.com.br/wp-content/uploads/2020/01/4026975-Flamavet.pdf",
      registro: "SP 000292-5.000030",
      status: "documentado",
      indicacao: "Dor e inflamação.",
      via: "Oral",
      frequencia: "A cada 24 h",
      posologia:
        "Primeiro dia 0,2 mg/kg; nos dias seguintes 0,1 mg/kg. Adultos até 35 dias; filhotes elegíveis até 7 dias, conforme avaliação veterinária.",
      apresentacoes: "Comprimidos 0,5 mg e 2 mg",
      interacoes:
        "Evitar associar AINEs, corticoides, anticoagulantes, digoxina, fluconazol, metotrexato e nefrotóxicos; cautela com IECA.",
      contraindicacoes:
        "Alergia ao meloxicam, úlcera gastrointestinal ativa, idade inferior a 4 meses, gestação ou lactação. Cautela renal, hepática, cardíaca e hematológica.",
    },
  },
  "flamavet-gatos": {
    Felina: {
      produto: "Flamavet oral",
      fonte:
        "https://www.uniaoquimica.com.br/wp-content/uploads/2020/01/4027053-BU-FLAMAVET-GATOS-2-3.pdf",
      registro: "SP 000292-5.000029",
      status: "documentado",
      indicacao: "Dor e inflamação.",
      via: "Oral",
      frequencia: "A cada 24 h",
      posologia:
        "Primeiro dia 0,1 mg/kg; nos dias seguintes 0,05 mg/kg. Adultos até 21 dias, conforme avaliação veterinária.",
      apresentacoes: "Comprimido 0,2 mg",
      interacoes:
        "Evitar associar AINEs, corticoides, anticoagulantes, digoxina, fluconazol, metotrexato e nefrotóxicos; cautela com IECA.",
      contraindicacoes:
        "Alergia ao meloxicam, úlcera gastrointestinal ativa, idade inferior a 12 meses, gestação ou lactação. Cautela renal, hepática, cardíaca e hematológica.",
    },
  },
  "agemoxi-cl": {
    Canina: {
      produto: "Agemoxi CL",
      fonte: "https://agener.com.br/wp-content/uploads/2020/03/4018330-Agemoxi-CL.pdf",
      registro: "SP 000292-5.000009",
      status: "documentado",
      indicacao: "Infecções por bactérias sensíveis especificadas na bula.",
      via: "Oral",
      frequencia: "A cada 12 h",
      posologia:
        "12,5 a 25,0 mg/kg da soma dos ativos por tomada, até 30 dias a critério veterinário.",
      apresentacoes: "Comprimidos 40 mg amoxicilina + 10 mg ácido clavulânico; 200 mg + 50 mg",
      interacoes:
        "Evitar associações com bacteriostáticos; metotrexato pode ter toxicidade aumentada.",
      contraindicacoes:
        "Alergia a penicilinas/cefalosporinas; segurança não avaliada em menores de 1 ano, gestantes ou lactantes.",
    },
    Felina: {
      produto: "Agemoxi CL",
      fonte: "https://agener.com.br/wp-content/uploads/2020/03/4018330-Agemoxi-CL.pdf",
      registro: "SP 000292-5.000009",
      status: "documentado",
      indicacao: "Infecções por bactérias sensíveis especificadas na bula.",
      via: "Oral",
      frequencia: "A cada 12 h",
      posologia:
        "12,5 a 25,0 mg/kg da soma dos ativos por tomada, até 30 dias a critério veterinário.",
      apresentacoes: "Comprimidos 40 mg amoxicilina + 10 mg ácido clavulânico; 200 mg + 50 mg",
      interacoes:
        "Evitar associações com bacteriostáticos; metotrexato pode ter toxicidade aumentada.",
      contraindicacoes:
        "Alergia a penicilinas/cefalosporinas; segurança não avaliada em menores de 1 ano, gestantes ou lactantes.",
    },
  },
  doxitrat: {
    Canina: {
      produto: "Doxitrat 80 e 200 mg",
      fonte: "https://agener.com.br/wp-content/uploads/2021/01/BU-DOXITRAT-80MG-E-200MG.pdf",
      registro: "7.372 (80 mg); 8.366 (200 mg)",
      status: "documentado",
      indicacao: "Infecções sensíveis documentadas na bula.",
      via: "Oral",
      frequencia: "Intervalo depende do esquema",
      posologia:
        "Maioria das infecções: 5 mg/kg a cada 12 h ou 10 mg/kg a cada 24 h por 7 a 10 dias. A bula possui esquemas distintos por agente, consultar integralmente.",
      apresentacoes: "Comprimidos 80 e 200 mg de doxiciclina base",
      interacoes:
        "Cátions e antiácidos reduzem absorção; evitar bactericidas e hepatotóxicos; indutores enzimáticos requerem avaliação.",
      contraindicacoes:
        "Alergia a tetraciclinas, gestação/lactação e hepatopatia grave; risco de alteração da dentição em desenvolvimento.",
    },
    Felina: {
      produto: "Doxitrat 80 e 200 mg",
      fonte: "https://agener.com.br/wp-content/uploads/2021/01/BU-DOXITRAT-80MG-E-200MG.pdf",
      registro: "7.372 (80 mg); 8.366 (200 mg)",
      status: "documentado",
      indicacao: "Infecções sensíveis documentadas na bula.",
      via: "Oral",
      frequencia: "Intervalo depende do esquema",
      posologia:
        "Maioria das infecções: 5 mg/kg a cada 12 h ou 10 mg/kg a cada 24 h por 7 a 10 dias. A bula possui esquemas distintos por agente, consultar integralmente.",
      apresentacoes: "Comprimidos 80 e 200 mg de doxiciclina base",
      interacoes:
        "Cátions e antiácidos reduzem absorção; evitar bactericidas e hepatotóxicos; indutores enzimáticos requerem avaliação.",
      contraindicacoes:
        "Alergia a tetraciclinas, gestação/lactação e hepatopatia grave; risco de alteração da dentição em desenvolvimento.",
    },
  },
  "cerenia-comp": {
    Canina: {
      produto: "Cerenia comprimidos",
      fonte:
        "https://www2.zoetis.com.br/content/pt/pages/Especies/Caes-e-Gatos/Veterinario/Bulario/_assets/cerenia-comprimidos.pdf",
      registro: "9.537/2010",
      status: "documentado",
      indicacao: "Prevenção de vômito agudo e cinetose em cães.",
      via: "Oral",
      frequencia: "Diária; esquema depende da indicação",
      posologia:
        "Vomito agudo: mínimo 2 mg/kg uma vez ao dia até 5 dias. Cinetose: mínimo 8 mg/kg 2 h antes da viagem, até 2 dias consecutivos.",
      apresentacoes: "Comprimidos 16, 24, 60 e 160 mg",
      interacoes: "Compatibilidade com outras terapias deve ser avaliada conforme a bula.",
      contraindicacoes:
        "Segurança não demonstrada em menores de 16 semanas, gestação/lactação, obstrução digestiva ou intoxicação.",
    },
  },
  zelotril: {
    Canina: {
      produto: "Zelotril 150 mg",
      fonte:
        "https://www.uniaoquimica.com.br/wp-content/uploads/2020/01/4007902-Zelotril-150-mg.pdf",
      registro: "8.908",
      status: "documentado",
      indicacao: "Infecções por microrganismos sensíveis.",
      via: "Oral",
      frequencia: "A cada 24 h",
      posologia:
        "5 mg/kg/dia, mínimo 7 dias; avaliar resposta e continuidade de acordo com a bula.",
      apresentacoes: "Comprimido de 150 mg",
      interacoes:
        "Cátions e sucralfato reduzem absorção; possível antagonismo com cloranfenicol/rifampicina/sulfonamidas; monitorar anticoagulantes.",
      contraindicacoes:
        "Alergia a quinolonas, fase de crescimento rápido; cautela em nefropatia grave ou alteração neurológica.",
    },
    Felina: {
      produto: "Zelotril 150 mg",
      fonte:
        "https://www.uniaoquimica.com.br/wp-content/uploads/2020/01/4007902-Zelotril-150-mg.pdf",
      registro: "8.908",
      status: "documentado",
      indicacao: "Infecções por microrganismos sensíveis.",
      via: "Oral",
      frequencia: "A cada 24 h",
      posologia:
        "5 mg/kg/dia, mínimo 7 dias; avaliar resposta e continuidade de acordo com a bula.",
      apresentacoes: "Comprimido de 150 mg",
      interacoes:
        "Cátions e sucralfato reduzem absorção; possível antagonismo com cloranfenicol/rifampicina/sulfonamidas; monitorar anticoagulantes.",
      contraindicacoes:
        "Alergia a quinolonas, fase de crescimento rápido; cautela em nefropatia grave ou alteração neurológica. Não utilizar abaixo de 8 semanas; risco de lesão retiniana com doses elevadas, não exceder a dose indicada.",
    },
  },
  "cerenia-inj": {
    Canina: {
      produto: "Cerenia solução injetável",
      fonte:
        "https://www2.zoetis.com.br/content/pt/pages/Especies/Caes-e-Gatos/Veterinario/Bulario/_assets/cerenia-injetavel.pdf",
      registro: "SP 000072-8.000036",
      status: "documentado",
      indicacao: "Prevenção e tratamento de vômito agudo em cães.",
      via: "Subcutânea",
      frequencia: "A cada 24 h",
      posologia:
        "1 mg/kg SC diariamente até 5 dias; bula brasileira consultada não estabelece via IV.",
      apresentacoes: "10 mg/mL, frasco 20 mL",
      interacoes: "Avaliar compatibilidade das terapias concomitantes.",
      contraindicacoes:
        "Segurança não estabelecida em gestação/lactação e pacientes com obstrução digestiva ou intoxicação.",
    },
  },
  clinbacter: {
    Canina: {
      produto: "Clinbacter",
      fonte: "https://www.uniaoquimica.com.br/wp-content/uploads/2021/05/4020676-Clinbacter.pdf",
      registro: "SP 000292-5.000019",
      status: "documentado",
      indicacao: "Infecções por cepas sensíveis; conferir lista por espécie.",
      via: "Oral",
      frequencia: "A cada 12 h",
      posologia: "10 mg/kg por tomada; após comprimido, oferecer água ou alimento conforme bula.",
      apresentacoes: "Comprimidos 75, 150 e 300 mg de clindamicina base",
      interacoes:
        "Não associar ciclosporina ou eritromicina; cautela com bloqueadores neuromusculares.",
      contraindicacoes:
        "Alergia a lincosamidas; evitar neonatos; cautela em hepatopatia ou nefropatia grave; sem estudos em gestantes, lactantes e menores de 1 ano.",
    },
    Felina: {
      produto: "Clinbacter",
      fonte: "https://www.uniaoquimica.com.br/wp-content/uploads/2021/05/4020676-Clinbacter.pdf",
      registro: "SP 000292-5.000019",
      status: "documentado",
      indicacao: "Infecções por cepas sensíveis; conferir lista por espécie.",
      via: "Oral",
      frequencia: "A cada 12 h",
      posologia: "10 mg/kg por tomada; após comprimido, oferecer água ou alimento conforme bula.",
      apresentacoes: "Comprimidos 75, 150 e 300 mg de clindamicina base",
      interacoes:
        "Não associar ciclosporina ou eritromicina; cautela com bloqueadores neuromusculares.",
      contraindicacoes:
        "Alergia a lincosamidas; evitar neonatos; cautela em hepatopatia ou nefropatia grave; sem estudos em gestantes, lactantes e menores de 1 ano.",
    },
  },
  convenia: {
    Canina: {
      produto: "Convenia",
      fonte:
        "https://www.zoetis.com.br/_locale-assets/arquivos/animais-de-companhia/bula-convenia.pdf",
      registro: "9.364",
      status: "documentado",
      indicacao:
        "Infecções cutâneas por agentes sensíveis; também indicações urinárias e periodontais específicas da bula.",
      via: "Subcutânea",
      frequencia: "Dose única; segunda aplicação conforme indicação cutânea canina",
      posologia:
        "8 mg/kg SC uma vez. Em infecções cutâneas caninas, pode haver segunda aplicação após 14 dias.",
      apresentacoes: "Frascos 320 mg + 4 mL ou 800 mg + 10 mL de diluente; 80 mg/mL reconstituído",
      interacoes:
        "Compatibilidade com fármacos ligados a proteínas deve ser monitorada; estudo concomitante não estabelecido.",
      contraindicacoes:
        "Alergia a cefovecina/betalactâmicos; segurança não estabelecida em menores de 4 meses, gestação ou lactação; vias IM e IV não estabelecidas.",
    },
    Felina: {
      produto: "Convenia",
      fonte:
        "https://www.zoetis.com.br/_locale-assets/arquivos/animais-de-companhia/bula-convenia.pdf",
      registro: "9.364",
      status: "documentado",
      indicacao:
        "Infecções de pele e trato urinário pelos agentes sensíveis especificados na bula.",
      via: "Subcutânea",
      frequencia: "Dose única",
      posologia: "8 mg/kg SC uma vez. Não extrapolar a regra de repetição canina para felinos.",
      apresentacoes: "Frascos 320 mg + 4 mL ou 800 mg + 10 mL de diluente; 80 mg/mL reconstituído",
      interacoes:
        "Compatibilidade com fármacos ligados a proteínas deve ser monitorada; estudo concomitante não estabelecido.",
      contraindicacoes:
        "Alergia a cefovecina/betalactâmicos; segurança não estabelecida em menores de 4 meses, gestação ou lactação; vias IM e IV não estabelecidas.",
    },
  },
  "panacur-10": {
    Canina: {
      produto: "Panacur 10%",
      fonte: "https://www.msd-saude-animal.com.br/produto/panacur-10/",
      registro: "",
      status: "parcial",
      indicacao: "Helmintos gastrointestinais e Giardia na espécie canina.",
      via: "Oral",
      frequencia: "Dose única ou diária por 3 dias",
      posologia: "",
      apresentacoes: "Suspensão 100 mg/mL",
      interacoes: "",
      contraindicacoes: "",
    },
    Bovina: {
      produto: "Panacur 10%",
      fonte: "https://www.msd-saude-animal.com.br/produto/panacur-10/",
      registro: "",
      status: "parcial",
      indicacao: "Controle de nematódeos digestivos bovinos especificados pelo fabricante.",
      via: "Oral",
      frequencia: "Dose única conforme resumo do fabricante",
      posologia: "",
      apresentacoes: "Suspensão 100 mg/mL; 20 mL ou 1 L",
      interacoes: "",
      contraindicacoes:
        "Carência informada no resumo: 11 dias para abate, cinco dias para leite. Conferir bula vigente e carência antes de uso.",
    },
  },
  "revolution-6-caes": {
    Canina: {
      produto: "Revolution 6%",
      fonte:
        "https://www2.zoetis.com.br/content/pt/pages/Esp%C3%A9cies/Caes-e-Gatos/Veterinario/Bulario/_assets/revolution-6.pdf",
      registro: "",
      status: "parcial",
      indicacao: "Controle de ectoparasitos e outros parasitos especificados por espécie na bula.",
      via: "Tópico",
      frequencia: "Mensal conforme indicação",
      posologia: "",
      apresentacoes: "Tubos 15 mg em 0,25 mL na tabela canina da bula 6%",
      interacoes: "",
      contraindicacoes: "Uso a partir de seis semanas; não aplicar em pele rachada ou pelo úmido.",
    },
  },
  "revolution-6-gatos": {
    Felina: {
      produto: "Revolution 6%",
      fonte:
        "https://www2.zoetis.com.br/content/pt/pages/Esp%C3%A9cies/Caes-e-Gatos/Veterinario/Bulario/_assets/revolution-6.pdf",
      registro: "",
      status: "parcial",
      indicacao: "Controle de ectoparasitos e outros parasitos especificados por espécie na bula.",
      via: "Tópico",
      frequencia: "Mensal conforme indicação",
      posologia: "",
      apresentacoes: "Tubos 15 mg em 0,25 mL ou 45 mg em 0,75 mL",
      interacoes: "",
      contraindicacoes: "Uso a partir de seis semanas; não aplicar em pele rachada ou pelo úmido.",
    },
  },
  carproflan: {
    Canina: {
      produto: "Carproflan 75 mg",
      fonte:
        "https://www.uniaoquimica.com.br/wp-content/uploads/2020/01/4036484-Carproflan-75mg.pdf",
      registro: "SP 000292-5.000066",
      status: "documentado",
      indicacao: "Dor, febre e inflamação em cães, especialmente osteoartrite.",
      via: "Oral",
      frequencia: "Conforme esquema escolhido de bula",
      posologia:
        "4,4 mg/kg uma vez ao dia OU 2,2 mg/kg duas vezes por dia, por 14 dias ou prolongamento avaliado pelo veterinário.",
      apresentacoes: "Comprimido 75 mg",
      interacoes:
        "Cautela com diuréticos, IECA, digoxina, outros AINEs, corticoides, aminoglicosídeos e cisplatina.",
      contraindicacoes:
        "Não usar em desidratação, hipovolemia, hipotensão e coagulopatias; cautela em hemorragia digestiva, doença renal, cardíaca ou hepatobiliar; não recomendado na gestação/lactação.",
    },
  },
  "meticorten-5": {
    Canina: {
      produto: "Meticorten Veterinário 5 mg",
      fonte: "https://www.msd-saude-animal.com.br/produto/meticorten-veterinario-5-mg/",
      registro: "",
      status: "parcial",
      indicacao: "Condições responsivas a corticoides descritas na fonte.",
      via: "Oral",
      frequencia: "A cada 24 h, com ajuste individual",
      posologia: "",
      apresentacoes: "Comprimidos 5 mg",
      interacoes: "Pode aumentar necessidade de insulina em pacientes diabeticos.",
      contraindicacoes:
        "Úlcera peptica ou corneana; hiperadrenocorticismo; último terço de gestação. Cautela em diabetes, hipertensão, cardiopatia e nefropatia.",
    },
    Felina: {
      produto: "Meticorten Veterinário 5 mg",
      fonte: "https://www.msd-saude-animal.com.br/produto/meticorten-veterinario-5-mg/",
      registro: "",
      status: "parcial",
      indicacao: "Condições responsivas a corticoides descritas na fonte.",
      via: "Oral",
      frequencia: "A cada 24 h, com ajuste individual",
      posologia: "",
      apresentacoes: "Comprimidos 5 mg",
      interacoes: "Pode aumentar necessidade de insulina em pacientes diabeticos.",
      contraindicacoes:
        "Úlcera peptica ou corneana; hiperadrenocorticismo; último terço de gestação. Cautela em diabetes, hipertensão, cardiopatia e nefropatia.",
    },
  },
  apoquel: {
    Canina: {
      produto: "Apoquel comprimidos",
      fonte:
        "https://www2.zoetis.com.br/content/pt/pages/Especies/Caes-e-Gatos/Veterinario/Bulario/_assets/Apoquel_bula_2023_40041486.pdf",
      registro: "SP 000072-8.000002",
      status: "documentado",
      indicacao: "Prurido alérgico e sinais de dermatite atópica canina.",
      via: "Oral",
      frequencia: "Duas vezes ao dia por 14 dias; depois uma vez ao dia",
      posologia: "0,4 a 0,6 mg/kg por tomada conforme intervalo e fase de tratamento.",
      apresentacoes: "Comprimidos 3,6; 5,4 e 16 mg",
      interacoes:
        "Não avaliada associação com corticoides, ciclosporina ou outros imunossupressores sistêmicos.",
      contraindicacoes:
        "Menores de 12 meses, infecções graves, gestação, lactação ou reprodução. Monitorar infecções, demodicose e neoplasia.",
    },
  },
  caninsulin: {
    Canina: {
      produto: "Caninsulin 40 UI/mL",
      fonte: "https://www.msd-saude-animal.com.br/downloads/bula-caninsulin-40ml/",
      registro: "SP 000036-1.000031",
      status: "documentado",
      indicacao: "Diabetes mellitus de cães e gatos.",
      via: "Subcutânea",
      frequencia: "Individual; inicialmente 24 h em cães e 12 h em gatos",
      posologia:
        "Dose inicial 0,5 UI/kg uma vez ao dia, arredondada para baixo em UI; ajuste individual pela curva glicêmica.",
      apresentacoes: "Suspensão 40 UI/mL; frascos 2,5 ou 10 mL; cartucho 2,7 mL",
      interacoes: "Evitar progestágenos; cautela com corticoides.",
      contraindicacoes:
        "Não indicado para inicio de tratamento na cetoacidose. Não administrar IV. Hipoglicemia exige atenção imediata.",
    },
    Felina: {
      produto: "Caninsulin 40 UI/mL",
      fonte: "https://www.msd-saude-animal.com.br/downloads/bula-caninsulin-40ml/",
      registro: "SP 000036-1.000031",
      status: "documentado",
      indicacao: "Diabetes mellitus de cães e gatos.",
      via: "Subcutânea",
      frequencia: "A cada 12 h, individual",
      posologia:
        "Inicial 1 UI por gato se glicemia inferior a 360 mg/dL, ou 2 UI por gato a partir de 360 mg/dL, a cada 12 h; ajustes pela curva glicêmica.",
      apresentacoes: "Suspensão 40 UI/mL; frascos 2,5 ou 10 mL; cartucho 2,7 mL",
      interacoes: "Evitar progestágenos; cautela com corticoides.",
      contraindicacoes:
        "Não indicado para inicio de tratamento na cetoacidose. Não administrar IV. Hipoglicemia exige atenção imediata.",
    },
  },
  ceftrat: {
    Canina: {
      produto: "Ceftrat",
      fonte:
        "https://www.uniaoquimica.com.br/wp-content/uploads/2023/01/4028415-BU-CEFTRAT-COM.pdf",
      registro: "SP 000292-5.000020",
      status: "documentado",
      indicacao: "Infecções bacterianas sensíveis na espécie canina.",
      via: "Oral",
      frequencia: "A cada 24 h",
      posologia:
        "5 a 10 mg/kg por tomada; conforme gravidade, até 10 dias segundo bula e avaliação do veterinário.",
      apresentacoes: "Comprimidos 100 e 200 mg de cefpodoxima",
      interacoes:
        "Nefrotóxicos aumentam risco renal; antiácidos, bloqueadores H2 e IBP podem reduzir absorção; probenecida pode aumentar exposição.",
      contraindicacoes:
        "Alergia aos componentes; menores de 4 meses, gestantes ou lactantes; ajustar conforme função renal e cautela em distúrbios convulsivos.",
    },
  },
  endogard: {
    Canina: {
      produto: "Endogard",
      fonte:
        "https://br.virbac.com/files/live/sites/virbac-br/files/predefined-files/products/Bula%20Endogar.pdf",
      registro: "9250/2006",
      status: "documentado",
      indicacao: "Endoparasitoses caninas nas indicações da bula.",
      via: "Oral",
      frequencia: "Depende do parasito e finalidade",
      posologia:
        "Por tomada: febantel 15 mg/kg, pirantel 14,4 mg/kg, praziquantel 5 mg/kg, ivermectina 0,006 mg/kg. Giardia: a cada 24 h por 3 dias; outros parasitos e prevênção conforme a bula.",
      apresentacoes: "Endogard 2,5; Endogard 10; Endogard 30, comprimidos",
      interacoes: "Evitar composto piperazínico.",
      contraindicacoes: "Não usar concomitantemente com piperazina. Uso canino na bula.",
    },
  },
  otocalm: {
    Canina: {
      produto: "Otocalm",
      fonte: "https://www.uniaoquimica.com.br/wp-content/uploads/2023/01/4036499-OTOCALM.pdf",
      registro: "SP 000292-5.000067",
      status: "documentado",
      indicacao: "Otites externas por bactérias e fungos sensíveis.",
      via: "Instilação otológica",
      frequencia: "Duas vezes ao dia",
      posologia:
        "Até 15 kg: 4 gotas por conduto; cães acima de 15 kg: 6 gotas. Duas vezes ao dia. Otite aguda: 7 dias; crônica: avaliação individual.",
      apresentacoes:
        "Frasco 14 mL; por 100 mL: 300 mg sulfato de gentamicina, 4000 mg tiabendazol, 95 mg valerato de betametasona, 2000 mg cloridrato de lidocaína",
      interacoes: "Não associar corticoide parenteral durante tratamento.",
      contraindicacoes: "Hipersensibilidade aos componentes da fórmula.",
    },
    Felina: {
      produto: "Otocalm",
      fonte: "https://www.uniaoquimica.com.br/wp-content/uploads/2023/01/4036499-OTOCALM.pdf",
      registro: "SP 000292-5.000067",
      status: "documentado",
      indicacao: "Otites externas por bactérias e fungos sensíveis.",
      via: "Instilação otológica",
      frequencia: "Duas vezes ao dia",
      posologia:
        "Para peso até 15 kg, 4 gotas por conduto, duas vezes ao dia. Bula não informa esquema felino acima de 15 kg. Otite aguda: 7 dias; crônica: avaliação individual.",
      apresentacoes:
        "Frasco 14 mL; por 100 mL: 300 mg sulfato de gentamicina, 4000 mg tiabendazol, 95 mg valerato de betametasona, 2000 mg cloridrato de lidocaína",
      interacoes: "Não associar corticoide parenteral durante tratamento.",
      contraindicacoes: "Hipersensibilidade aos componentes da fórmula.",
    },
  },
};
