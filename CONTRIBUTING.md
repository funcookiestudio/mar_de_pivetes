# Contribuindo

1. Crie uma branch a partir da `main`.
2. Antes de abrir a PR, rode `bun run check`. O CI executa exatamente isso.
3. Mantenha cada PR pequena e com um único propósito. **Não misture refatoração com funcionalidade nova.**
4. Escreva mensagens de commit descritivas (`feat:`, `fix:`, `refactor:`, `chore:`, `docs:`, `test:`).
5. Código novo: sem `any`, sem `console.log`, arquivos curtos (meta: abaixo de 300 linhas) e nomes que dispensam comentário.
6. Lógica pura (física, balística, matemática) deve ter teste em `tests/`.
7. Libere recursos: todo `addEventListener`, inscrição e objeto Three.js criado precisa ser removido em `dispose()`.
