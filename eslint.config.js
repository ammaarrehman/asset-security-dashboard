import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist/**', 'coverage/**', 'archive/**'] },
  ...tseslint.configs.recommended,
)
