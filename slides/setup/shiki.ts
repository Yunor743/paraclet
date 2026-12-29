// Code in the art direction's colors: bone, ash, a warm sand for strings.
// No red: red is the AI stepping in.
const paraclet = {
  name: 'paraclet',
  type: 'dark',
  colors: { 'editor.background': '#0f0d0d', 'editor.foreground': '#e2d8c4' },
  tokenColors: [
    { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: '#9c9282', fontStyle: 'italic' } },
    { scope: ['string', 'string.quoted'], settings: { foreground: '#d9c8a8' } },
    { scope: ['constant.numeric', 'constant.language', 'constant.language.boolean'], settings: { foreground: '#e7a04a' } },
    { scope: ['entity.name.tag', 'support.type.property-name', 'variable.other.key', 'keyword'], settings: { foreground: '#e2d8c4', fontStyle: 'bold' } },
    { scope: ['entity.name.section', 'punctuation.definition.table', 'meta.tag.table'], settings: { foreground: '#9c9282' } },
    { scope: ['punctuation', 'keyword.operator'], settings: { foreground: '#9c9282' } },
  ],
}

export default () => ({
  themes: { dark: paraclet, light: paraclet },
})
