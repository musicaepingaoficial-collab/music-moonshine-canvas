import { Users, CreditCard, Library, HardDrive, DollarSign, LayoutDashboard, FolderOpen, BadgeDollarSign, Settings, Target, Bell, Archive, ImagePlay, Truck, Video, Disc, MessageSquare, MailWarning, Share2, Radar, BarChart3, Activity } from "lucide-react";
import logo from "@/assets/logo.webp";
import { NavLink } from "@/components/NavLink";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  useSidebar,
} from "@/components/ui/sidebar";

const adminItems = [
  { title: "Dashboard", url: "/admin", icon: LayoutDashboard },
  { title: "Usuários", url: "/admin/usuarios", icon: Users },
  { title: "Assinaturas", url: "/admin/assinaturas", icon: CreditCard },
  { title: "Biblioteca", url: "/admin/biblioteca", icon: Library },
  { title: "Drives", url: "/admin/drives", icon: HardDrive },
  { title: "Planos", url: "/admin/planos", icon: BadgeDollarSign },
  { title: "Repertórios", url: "/admin/repertorios", icon: FolderOpen },
  { title: "Repertórios Atualizados", url: "/admin/pdfs", icon: Archive },
  { title: "Banners", url: "/admin/anuncios", icon: ImagePlay },
  { title: "Fornecedores", url: "/admin/fornecedores", icon: Truck },
  { title: "Financeiro", url: "/admin/financeiro", icon: DollarSign },
  { title: "Análise de Vendas", url: "/admin/vendas-stats", icon: BarChart3 },
  { title: "Site", url: "/admin/site", icon: Settings },
  { title: "Pixels", url: "/admin/pixels", icon: Target },
  { title: "Rastreamento", url: "/admin/rastreamento", icon: Radar },
  { title: "Diagnóstico do PWA", url: "/admin/pwa-diagnostico", icon: Activity },
  { title: "Notificações", url: "/admin/notificacoes", icon: Bell },
  { title: "Tutoriais", url: "/admin/tutoriais", icon: Video },
  { title: "Discografias", url: "/admin/discografias", icon: Disc },
  { title: "Popup", url: "/admin/popup", icon: MessageSquare },
  { title: "Recuperação", url: "/admin/recuperacao", icon: MailWarning },
  { title: "Afiliados", url: "/admin/afiliados", icon: Share2 },
];

export function AdminSidebar() {
  const { state, isMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;

  return (
    <Sidebar collapsible="icon" className="border-r-0 bg-sidebar">
      <SidebarHeader className="p-4">
        <NavLink to="/admin" className="flex items-center gap-2">
          <img
            src={logo}
            alt="Repertório Música e Pinga"
            className="h-9 w-9 rounded-lg object-cover shrink-0"
          />
          {!collapsed && (
            <span className="text-base font-bold tracking-tight text-foreground leading-tight">
              Admin
            </span>
          )}
        </NavLink>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="text-muted-foreground/60 text-xs uppercase tracking-widest">
            Painel
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {adminItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild>
                    <NavLink
                      to={item.url}
                      end
                      className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                      activeClassName="bg-sidebar-accent text-primary font-medium"
                    >
                      <item.icon className="h-5 w-5 shrink-0" />
                      {!collapsed && <span>{item.title}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
