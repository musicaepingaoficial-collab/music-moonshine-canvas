# Operação em produção

Checklist objetivo para manter o Música e Pinga disponível e detectar falhas antes dos clientes.

## Todos os dias

- Conferir no painel administrativo pagamentos aprovados, pendentes e recusados.
- Conferir se pagamentos aprovados criaram uma assinatura ativa com a validade correta.
- Conferir falhas recentes no envio de e-mails de acesso e recuperação.
- Abrir a página inicial e validar login, reprodução e download de uma música.
- Verificar alertas e erros recentes das Edge Functions no Supabase.

## Toda semana

- Confirmar que o backup mais recente do banco foi concluído no painel do Supabase.
- Conferir espaço usado no Supabase e na Hostinger.
- Validar os eventos de compra nos painéis da Meta e da UTMify.
- Revisar usuários com pagamento aprovado sem assinatura ativa e assinaturas duplicadas.
- Atualizar uma amostra do acervo e confirmar reprodução e download no celular e no computador.

## Todo mês

- Exportar uma cópia do banco e armazená-la fora da conta do Supabase, em local com acesso restrito.
- Testar a restauração do backup em um projeto de homologação, nunca diretamente em produção.
- Revisar acessos de administradores, chaves, webhooks e integrações que não são mais utilizadas.
- Executar `bun run typecheck`, `bun run test` e `bun run build` antes de publicar alterações.
- Conferir domínio, certificado HTTPS, e-mails transacionais e links de suporte.

## Resposta a incidentes

1. Registrar horário, página afetada, usuário e mensagem de erro sem copiar senhas, tokens ou dados de cartão.
2. Se houver risco de cobrança duplicada ou vazamento, suspender apenas o fluxo afetado.
3. Consultar logs do Supabase, Mercado Pago e Hostinger pelo mesmo intervalo de tempo.
4. Corrigir em uma branch, validar localmente e publicar pelo fluxo automatizado do GitHub.
5. Confirmar o resultado em produção e registrar causa, correção e prevenção.

## Restauração de backup

1. Criar um projeto Supabase temporário e isolado.
2. Restaurar nele o backup escolhido.
3. Conferir contagens e vínculos de usuários, assinaturas, planos, músicas e pagamentos.
4. Testar login, acesso por assinatura e download usando contas de teste.
5. Excluir o ambiente temporário somente depois de registrar o resultado do teste.

> Nunca restaure um backup diretamente em produção sem antes validar a cópia em um ambiente isolado.
