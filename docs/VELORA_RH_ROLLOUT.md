# Velora One — fase de controle de acessos RH

Este patch é uma **candidata a homologação**, não uma certificação de segurança multiempresa.

## Migração e acesso

1. Validar migrations/20261230_rh_manager.sql numa branch Neon separada.
2. O acesso de administrador geral usa a identidade verificada da tabela cc_hidden_developers (já existente). O papel de admin comercial continua separado.
3. /departamentos permite pré-cadastrar um colaborador RH com um conjunto explícito de poderes (papel efetivo rh_admin, sem Comercial).
4. Pré-cadastro não cria senha nem conta Neon Auth. O cadastro é /cadastro-lider e exige confirmação do e-mail pelo provedor. Líder pré-cadastrado deve ter unidade vinculada antes da ativação.
5. Suspensão desautoriza requisições da aplicação, inclusive com cookies antigos. Revogação de sessões no provedor ainda deve ser validada via Neon Auth. Não gravar diretamente nas tabelas gerenciadas de autenticação.
6. Aplicar migração de produção apenas antes de promover a versão validada; schema é aditivo. Rollback de código deve preservar tabelas e registros existentes.

## Limites obrigatórios de lançamento

- O esquema legado ainda é de um único cliente (26Fit). **Não cadastrar empresas externas nem declarar isolamento multiempresa** enquanto todas as operações, integrações, tabelas e anexos não tiverem vínculo de tenant, RLS/escopo de servidor e testes cruzados.
- Revisar todas as rotas de gestão comercial e diretório de unidades, incluindo convites legados, para possíveis acessos cruzados. Os novos gestores RH não recebem acesso comercial.
- As permissões foram agrupadas por módulos e ações de liderança/aulas; não equivalem a controles independentes de cada verbo para todos os recursos.
- A auditoria existente registra alterações de acesso e parte das operações de liderança. Implementar auditoria de downloads, aprovações, notificações e demais eventos com política de retenção.
- Verificar e-mail e sessão reais de contas de teste, testar todo o fluxo de líderes e gestores, confirmar documentos e logs, revisar dependências e políticas LGPD, rate limiting e MFA. Não usar dados ou credenciais pessoais de colaboradores para testes.
- Não liberar produção sem testes autenticados em ambiente isolado e migração verificada; não liberar usuários de outras empresas.
