# Fontes do painel Fluxo Central

As fontes abaixo viajam com o painel para ele ter a mesma aparência em qualquer máquina,
sem depender de instalação local. São cópias idênticas dos arquivos do repositório oficial.

| Arquivo | Família | Peso | SHA-256 |
|---|---|---|---|
| `iAWriterMonoS-Regular.ttf` | iA Writer Mono S | 400 | `929605302a57250e…` |
| `iAWriterMonoS-Bold.ttf` | iA Writer Mono S | 700 | `76aa5b5b4f9091a9…` |
| `iAWriterQuattroS-Regular.ttf` | iA Writer Quattro S | 400 | `6e367e0e00e057d3…` |
| `iAWriterQuattroS-Bold.ttf` | iA Writer Quattro S | 700 | `40dbb1ffed472cdc…` |

- **Origem:** <https://github.com/iaolo/iA-Fonts> (pastas `iA Writer Mono/Static` e `iA Writer Quattro/Static`), versão 2.000 dos arquivos.
- **Licença:** SIL Open Font License 1.1. Texto completo em `LICENSE.md`, igual ao do repositório de origem.
  Nomes reservados pela licença: "iA Writer" e "Plex". As fontes são modificações do IBM Plex, feitas pela iA.
- **Crédito pedido pelos autores:** usar as fontes fora de editores de texto exige creditar claramente o iA Writer.
  O crédito aparece no rodapé do painel (`index.html`).
- **Sem alterações:** os arquivos não foram convertidos de formato nem subconjuntos. A licença trata a mudança de
  formato como "versão modificada", que não pode usar o nome reservado.

Os estilos pedem o peso 500 em vários rótulos. Essas famílias só existem em Regular (400) e Bold (700), então o
navegador resolve 500 como Regular — o mesmo comportamento de quando as fontes vinham do sistema.

Se os arquivos não puderem ser carregados, a pilha de substituição em `estilo.css` entra em uso:
IBM Plex Sans, Segoe UI, Noto Sans, Helvetica Neue (texto); Cascadia Code, SF Mono, JetBrains Mono, Roboto Mono,
Consolas, DejaVu Sans Mono (monoespaçada).
