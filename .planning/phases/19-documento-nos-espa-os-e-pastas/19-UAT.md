---
status: testing
phase: 19-documento-nos-espa-os-e-pastas
source: [19-VERIFICATION.md]
started: 2026-11-27T21:30:00Z
updated: 2026-11-27T21:30:00Z
---

## Current Test

number: 1
name: Roteiro 1 — criar um Documento num Espaço pelo "+" da barra lateral, escrever, esperar o "Salvo" e apertar F5
expected: |
  O Documento abre sozinho na página dele; o indicador passa por "Salvando…" até "Salvo"; depois do F5 o texto continua.
awaiting: user response (só depois da publicação única da Fase 18 + Fase 19)

## Tests

### 1. Roteiro 1 — criar um Documento num Espaço pelo "+" da barra lateral, escrever, esperar o "Salvo" e apertar F5
expected: O Documento abre sozinho na página dele; o indicador passa por "Salvando…" até "Salvo"; depois do F5 o texto continua.
result: [pending]

### 2. Roteiro 2 — criar um Documento numa Subpasta pelo menu "Criar nesta Subpasta"
expected: Aparece na seção "Documentos" da Subpasta e na árvore, depois das Listas.
result: [pending]

### 3. Roteiro 3 — abrir o mesmo Documento em duas abas reais, salvar na A e escrever na B
expected: A B mostra "Este Documento foi alterado por outra pessoa. Recarregue para continuar." com "Copiar meu texto" e "Recarregar"; nada da A é sobrescrito em silêncio.
result: [pending]

### 4. Roteiro 4 — usar a barra do editor (título, negrito, lista, lista numerada, link) e digitar um link javascript:alert(1)
expected: A sintaxe entra no texto; na leitura o javascript: aparece como texto e não é clicável; um link https:// é clicável.
result: [pending]

### 5. Roteiro 5 — pela linha da árvore: Renomear, Mover para…, Subir e Descer
expected: O título muda e o nome completo aparece no title (mouse); Mover recusa título repetido; Subir e Descer só mudam entre Documentos irmãos.
result: [pending]

### 6. Roteiro 6 — arquivar o Documento, ligar "Mostrar arquivados", Restaurar
expected: Some da árvore; com o interruptor aparece com o selo; Restaurar o devolve.
result: [pending]

### 7. Roteiro 7 — mandar a Pasta do Documento à Lixeira, abrir a página de Lixeira, tentar restaurar o Documento antes da Pasta, depois restaurar a Pasta
expected: O Documento vai junto e aparece na Lixeira; restaurar só o Documento recusa; restaurar a Pasta o traz de volta.
result: [pending]

### 8. Roteiro 8 — entrar com um Membro que não alcança o Espaço (por exemplo o privado de Marketing) e abrir o endereço do Documento
expected: Não aparece na árvore; o endereço mostra "Documento não encontrado." (a mesma tela de um endereço inventado).
result: [pending]

### 9. Roteiro 9 — abrir a Auditoria e filtrar por tipo
expected: Existe "Documento da equipe", sem repetir "Documento" do Conhecimento; as seis linhas de ciclo de vida aparecem; salvar o corpo não gera linha.
result: [pending]

### 10. Roteiro 10 — num Documento perto de 100.000 caracteres, gravar e ler a linha "gravacao medida" de updateDoc no log da api em produção
expected: Anotar tempo e idas ao banco; decide se a tabela própria (018) entra numa fase seguinte.
result: [pending]

### 11. Chrome e Safari: barra do editor sem corte em tela estreita, e o aviso do beforeunload ao sair com texto sem gravar
expected: Barra legível em tela estreita; o navegador avisa e o texto é gravado ao fechar a aba.
result: [pending]

## Summary

total: 11
passed: 0
issues: 0
pending: 11
skipped: 0
blocked: 0

## Gaps
