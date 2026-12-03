import { Link } from "react-router-dom";
import { ArrowLeft, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import logo from "@/assets/logo.webp";

const formatCpf = (value: string) => value.replace(/\D/g, "").replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");

export default function TermsPage() {
  const { data: settings, isLoading } = useSiteSettings();
  const supplierFields = [
    ["Nome civil completo", settings?.supplier_name],
    ["CPF", settings?.supplier_cpf],
    ["Endereço físico completo", settings?.supplier_address],
    ["E-mail de atendimento", settings?.supplier_email],
    ["Telefone de atendimento", settings?.supplier_phone],
  ].filter(([, value]) => !value).map(([label]) => label);
  const tradeName = settings?.supplier_trade_name || "Música e Pinga";
  const phoneDigits = settings?.supplier_phone?.replace(/\D/g, "") || "";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border/40">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <img src={logo} alt="Repertório Música e Pinga" className="h-9 w-9 rounded-lg object-cover" />
            <span className="font-semibold text-sm sm:text-base">Repertório Música e Pinga</span>
          </Link>
          <Link to="/">
            <Button variant="ghost" size="sm" className="gap-2">
              <ArrowLeft className="h-4 w-4" /> Voltar
            </Button>
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mb-2">Termos de Uso e Compra</h1>
        <p className="text-sm text-muted-foreground mb-8">Versão 2.0 — última atualização: 03/12/2026</p>

        {!isLoading && supplierFields.length > 0 && <div className="mb-8 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
          <div className="flex gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-500 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-700 dark:text-amber-300">Dados obrigatórios antes da publicação</p>
              <p className="text-sm text-muted-foreground mt-1">
                Preencha no Super Admin as informações abaixo antes de divulgar ou vender por esta página:
              </p>
              <ul className="list-disc pl-5 mt-2 text-sm">
                {supplierFields.map((field) => <li key={field}>PREENCHER: {field}</li>)}
              </ul>
            </div>
          </div>
        </div>}

        <div className="prose prose-invert max-w-none space-y-6 text-sm sm:text-base leading-relaxed text-foreground/90">
          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">1. Identificação e contato</h2>
            <p>
              Estes Termos regulam os serviços oferecidos por <strong>{settings?.supplier_name || "FORNECEDOR A PREENCHER"}</strong>,
              pessoa física inscrita no CPF sob o nº <strong>{settings?.supplier_cpf ? formatCpf(settings.supplier_cpf) : "PREENCHER"}</strong>,
              que atua sob a marca <strong>{tradeName}</strong> e é responsável pela plataforma Repertório Música e Pinga.
            </p>
            <ul className="list-disc pl-6 space-y-1">
              <li>Endereço físico: {settings?.supplier_address || "PREENCHER NO SUPER ADMIN"}.</li>
              <li>Atendimento, suporte e cancelamento: {settings?.supplier_email ? <a className="text-primary underline" href={`mailto:${settings.supplier_email}`}>{settings.supplier_email}</a> : "PREENCHER E-MAIL"} ou telefone {settings?.supplier_phone ? <a className="text-primary underline" href={`https://wa.me/${phoneDigits}`} target="_blank" rel="noreferrer">{settings.supplier_phone}</a> : "PREENCHER TELEFONE"}.</li>
              <li>Privacidade e dados pessoais: <a className="text-primary underline" href="mailto:privacidade@musicaepinga.com.br">privacidade@musicaepinga.com.br</a>.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">2. Aceitação</h2>
            <p>
              Ao criar uma conta, contratar um plano, comprar um repertório ou utilizar a plataforma, o usuário
              declara ter lido e aceitado estes Termos e a Política de Privacidade. Antes de finalizar a compra, o
              usuário poderá revisar o produto, o preço, a forma de pagamento e seus dados.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">3. O que é comercializado</h2>
            <p>
              A plataforma comercializa <strong>acesso ao serviço de curadoria, organização e disponibilização de
              repertórios musicais</strong> selecionados pela equipe Música e Pinga. Os repertórios são listas ou
              pacotes temáticos organizados por critérios como estilo, período, finalidade ou tendência.
            </p>
            <ul className="list-disc pl-6 space-y-1">
              <li>Não existe preço individual por música nem contratação de música avulsa.</li>
              <li>Na compra avulsa, a unidade comercializada é o repertório completo identificado na oferta, disponibilizado em arquivo ZIP.</li>
              <li>Na assinatura, o pagamento remunera o acesso temporário à plataforma, aos recursos e aos repertórios disponíveis durante a vigência do plano.</li>
              <li>Quando a interface permitir acessar ou baixar uma faixa separadamente, essa facilidade técnica não caracteriza venda individual da faixa.</li>
              <li>A compra não transfere ao usuário propriedade intelectual, autoria, marca ou direitos sobre composições, interpretações ou fonogramas.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">4. Repertórios e disponibilidade</h2>
            <p>
              A seleção, a ordem, a classificação, a capa e a apresentação dos repertórios são definidas pela equipe.
              O conteúdo e a composição do catálogo de assinatura podem ser atualizados ao longo do tempo. Alterações
              não afetam repertórios avulsos já comprados, que permanecem disponíveis enquanto o arquivo e a conta
              estiverem ativos, ressalvadas remoções necessárias por ordem legal, reclamação de titular de direitos,
              segurança ou força maior.
            </p>
            <p>
              A página de cada oferta informará as características essenciais, o tamanho aproximado do arquivo, o
              preço total, a forma de entrega e eventuais requisitos técnicos. Arquivos grandes exigem conexão estável
              e espaço livre suficiente no dispositivo do comprador.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">5. Planos, compras e pagamento</h2>
            <ul className="list-disc pl-6 space-y-1">
              <li>Os planos atualmente ofertados ao público são o mensal e o anual, pelos valores exibidos antes da contratação.</li>
              <li>Repertórios avulsos possuem preço próprio, informado na respectiva oferta.</li>
              <li>O pagamento é processado pelo Mercado Pago nas modalidades apresentadas no checkout.</li>
              <li>O acesso ou download é liberado após a confirmação do pagamento pelo processador.</li>
              <li>Salvo quando a oferta indicar expressamente cobrança recorrente, a compra não gera renovação automática.</li>
              <li>Não há frete físico. A entrega é exclusivamente digital pela conta do usuário.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">6. Direito de arrependimento e atendimento</h2>
            <p>
              O consumidor pode exercer o direito de arrependimento no prazo legal de <strong>7 (sete) dias corridos</strong>,
              contado da contratação, nos termos do art. 49 do Código de Defesa do Consumidor. A solicitação pode ser
              feita pelo e-mail ou WhatsApp informados nestes Termos. O recebimento será confirmado e, quando cabível, o estorno
              será solicitado ao meio de pagamento utilizado.
            </p>
            <p>
              Problemas técnicos de acesso ou entrega devem ser comunicados ao suporte para correção. Estes Termos não
              excluem garantia legal, direito a reexecução, abatimento, restituição ou outras medidas obrigatórias
              previstas na legislação aplicável.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">7. Cadastro e segurança da conta</h2>
            <ul className="list-disc pl-6 space-y-1">
              <li>O usuário deve fornecer dados verdadeiros e manter seus dados atualizados.</li>
              <li>A conta é pessoal e intransferível; login, senha e links de acesso não devem ser compartilhados.</li>
              <li>O usuário deve comunicar imediatamente qualquer uso não autorizado da conta.</li>
              <li>A plataforma pode adotar controles de sessão e medidas antifraude proporcionais.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">8. Licença de uso e proibições</h2>
            <p>
              A contratação concede licença limitada, pessoal, não exclusiva, intransferível e revogável para utilizar
              os recursos da plataforma e os repertórios adquiridos, dentro da finalidade informada na oferta e durante
              o período aplicável.
            </p>
            <p>É proibido:</p>
            <ul className="list-disc pl-6 space-y-1">
              <li>revender, redistribuir, sublicenciar, publicar ou compartilhar os arquivos ou links de download;</li>
              <li>compartilhar a conta ou permitir acesso coletivo não autorizado;</li>
              <li>remover créditos, marcas, metadados ou avisos de direitos;</li>
              <li>usar automações para extrair, copiar ou baixar o catálogo em massa;</li>
              <li>contornar controles de acesso ou utilizar o serviço para finalidade ilícita.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">9. Direitos autorais e direitos conexos</h2>
            <p>
              A curadoria, a organização e a apresentação dos repertórios não transferem nem substituem os direitos
              existentes sobre as obras musicais, letras, interpretações e fonogramas incluídos. Esses direitos
              permanecem com seus respectivos titulares.
            </p>
            <p>
              A disponibilização de conteúdo protegido deve observar as autorizações e licenças exigidas pela Lei nº
              9.610/1998. A denominação “repertório”, “playlist” ou “curadoria” não autoriza, por si só, reprodução,
              armazenamento, distribuição ou disponibilização de fonogramas protegidos.
            </p>
            <p>
              O comprador também é responsável por licenças eventualmente necessárias para execução pública em shows,
              eventos, estabelecimentos ou outros locais de frequência coletiva. A compra do repertório não substitui
              obrigações perante titulares, associações de gestão coletiva ou ECAD.
            </p>
            <p>
              Titulares de direitos podem encaminhar solicitação fundamentada de análise ou remoção pelo canal de
              atendimento. A plataforma poderá suspender preventivamente o conteúdo durante a apuração.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">10. Serviços de terceiros</h2>
            <p>
              Pagamentos, autenticação, hospedagem e entrega de arquivos dependem de fornecedores como Mercado Pago,
              Supabase, Google Drive e Hostinger. Falhas externas podem causar indisponibilidade temporária. Nesses
              casos, a plataforma buscará restabelecer o acesso ou oferecer solução compatível com os direitos do
              consumidor, sem afastar responsabilidades que não possam ser excluídas por lei.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">11. Suspensão e encerramento</h2>
            <p>
              A conta poderá ser suspensa em caso de fraude, compartilhamento, revenda, violação de direitos ou risco à
              segurança. Quando possível e adequado, o usuário será informado e poderá apresentar esclarecimentos. A
              suspensão não afasta direitos obrigatórios do consumidor nem autoriza retenção indevida de valores.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">12. Limites de responsabilidade</h2>
            <p>
              A plataforma não responde por uso ilícito realizado pelo usuário, incompatibilidade não informada do
              dispositivo, falta de espaço ou conexão do usuário, nem por danos causados exclusivamente por terceiros
              ou força maior. Nenhuma disposição destes Termos exclui responsabilidade por defeito do serviço, falha
              de segurança imputável à plataforma, publicidade enganosa, dolo, culpa grave ou direitos que a legislação
              brasileira considere indisponíveis.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">13. Privacidade</h2>
            <p>
              O tratamento de dados pessoais segue a <Link to="/privacidade" className="text-primary underline">Política de Privacidade</Link>.
              Dados de pagamento são processados pelo Mercado Pago; a plataforma não armazena os dados completos do cartão.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">14. Alterações destes Termos</h2>
            <p>
              Alterações relevantes serão identificadas por nova versão e data. Mudanças não reduzem retroativamente
              direitos de compras já concluídas. Quando necessário, será solicitada nova aceitação do usuário.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mt-6 mb-2">15. Lei aplicável e foro</h2>
            <p>
              Aplicam-se as leis brasileiras, especialmente o Código de Defesa do Consumidor, o Decreto nº 7.962/2013,
              a Lei Geral de Proteção de Dados e a Lei de Direitos Autorais. Fica preservado o foro do domicílio do
              consumidor quando aplicável.
            </p>
          </section>
        </div>

        <div className="mt-12 flex flex-wrap gap-3">
          <Link to="/privacidade"><Button variant="outline">Ver Política de Privacidade</Button></Link>
          <Link to="/"><Button>Voltar para o início</Button></Link>
        </div>
      </main>
    </div>
  );
}
