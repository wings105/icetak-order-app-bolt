import StaffQueue from './components/StaffQueue';
import SopCompliance from './pages/SopCompliance';
import { lazy, Suspense, useState } from 'react';
import { supabase } from './lib/supabase';
import './order-fulfillment-tracking';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import Dashboard from './pages/Dashboard';
import Orders from './pages/Orders';
import MarketplaceOrders from './pages/MarketplaceOrders';
import Customers from './pages/Customers';
import type { LinkedQrPayment } from './pages/CreateOrder';
import Payments from './pages/Payments';
import Finance from './pages/Finance';
import DailyBusinessReport from './pages/DailyBusinessReport';
import QrPayDailySummary, { type QrPayCreatePayload } from './pages/QrPayDailySummary';
import DraftWorkspace from './pages/DraftWorkspace';
import Shipping from './pages/Shipping';
import ClickUpQueue from './pages/ClickUpQueue';
import WhatsAppControl from './pages/WhatsAppControl';
import WhatsAppTemplates from './pages/WhatsAppTemplates';
import WhatsAppOutbox from './pages/WhatsAppOutbox';
import Integrations from './pages/Integrations';
import StaffRoles from './pages/StaffRoles';
import Settings from './pages/Settings';
import ChannelInbox from './pages/ChannelInbox';

const OpenAIControl=lazy(()=>import('./pages/OpenAIControl'));
const Automation=lazy(()=>import('./pages/Automation'));
const ShopeeOperations=lazy(()=>import('./pages/ShopeeOperations'));
const RenderTemplates = lazy(() => import('./pages/RenderTemplates'));
const CustomerFocus = lazy(() => import('./pages/CustomerFocus'));
const AiDashboard = lazy(() => import('./pages/AiDashboard'));
const AiLearningSettings = lazy(() => import('./pages/AiLearningSettings'));
const CreateOrder = lazy(() => import('./pages/CreateOrder'));
const PickupCounter = lazy(() => import('./pages/PickupCounter'));
const AcrylicProduction = lazy(() => import('./pages/AcrylicProduction'));
const Products = lazy(() => import('./pages/Products'));
const Stock = lazy(() => import('./pages/Stock'));
const TaskWorkspace = lazy(() => import('./pages/TaskWorkspace'));

const pageMap: Record<string, { title: string; subtitle?: string }> = {
  openai: {title:'OpenAI Control',subtitle:'Kredit, model, prompt & log API'},
  automation: {title:'Automation',subtitle:'WhatsApp, AutoBrief & rekod tindakan'},
  'task-workspace': {title:'Task Workspace',subtitle:'Designer & Production'},
  'acrylic-production': {title:'Production Acrylic',subtitle:'Acrylic & Artpaper · Cutting'},
  products: {title:'Produk',subtitle:'Katalog Shopee & website'},
  stock: {title:'Stok',subtitle:'Baki bahan, belian & auto deduct'},
  'shopee-monitor': {title:'Shopee Monitor',subtitle:'Webhook, alert & return'},
  'channel-inbox': { title: 'Channel / Inbox', subtitle: 'WhatsApp & Shopee' },
  'render-templates': { title: 'Render Templates', subtitle: 'Upload template & customize tulisan' },
  'customer-focus': { title: 'Fokus Customer', subtitle: 'Customer, order & tindakan harian' },
  'ai-dashboard': { title: 'AI Action Dashboard', subtitle: 'WhatsApp & Shopee · Semakan admin' },
  dashboard: { title: 'Business Command Center', subtitle: 'Seluruh operasi iCetak' },
  orders: { title: 'Orders', subtitle: 'Full order lifecycle' },
  'marketplace-orders': { title: 'Marketplace Orders', subtitle: 'Shopee & external marketplace orders' },
  'pickup-counter': { title: 'Pickup Counter', subtitle: 'Multi-order payment & secure handover' },
  customers: { title: 'Customer CRM', subtitle: 'Customer 360° & relationship management' },
  'create-order': { title: 'Create Order', subtitle: 'Prepaid, cash counter, QRPay & custom pricing' },
  payments: { title: 'Payments Center', subtitle: 'Transactions' },
  'daily-business-report': { title: 'Daily Business Report', subtitle: 'WhatsApp admin' },
  finance: { title: 'Finance', subtitle: 'Bank, wallet & accounting' },
  'qrpay-summary': { title: 'QRPay Daily', subtitle: 'Daily payment control' },
  'draft-orders': { title: 'Draft Orders', subtitle: 'Review, edit & payment linking' },
  shipping: { title: 'Shipping & Tracking', subtitle: 'Parcels' },
  'clickup-queue': { title: 'ClickUp Queue', subtitle: 'Activepieces production task queue' },
  'whatsapp-control': { title: 'WhatsApp Control', subtitle: 'Pipeline' },
  'whatsapp-templates': { title: 'WhatsApp Templates' },
  'whatsapp-outbox': { title: 'WhatsApp Outbox' },
  integrations: { title: 'Integrations', subtitle: 'Third-party' },
  staff: { title: 'Staff / Roles' },
  settings: { title: 'Settings', subtitle: 'Admin system settings' },
  'ai-learning': { title: 'AI Learning', subtitle: 'Weekly draft learning, rules and rollback' },
};

type AdminData = {
  admin?: { username?: string; display_name?: string; role?: string; permissions?: string[] };
  orders?: React.ComponentProps<typeof Dashboard>['adminOrders'];
  admins?: Array<{ username?: string; display_name?: string; email?: string; role?: string; permissions?: string[] }>;
};
type Props = { adminData?: AdminData };

export default function App({ adminData }: Props) {
  const initialParams=new URLSearchParams(window.location.search);
  const linkedOrder = initialParams.get('order')?.trim() || '';
  const linkedCustomer = initialParams.get('customer')?.trim() || '';
  const linkedView = initialParams.get('view')?.trim() || '';
  const initialPayment:LinkedQrPayment|null=initialParams.get('qrpay_tx')?{
    transactionId:initialParams.get('qrpay_tx')||'',
    amount:Number(initialParams.get('qrpay_amount')||0),
    phone:initialParams.get('qrpay_phone')||'',
    customerName:initialParams.get('qrpay_name')||'',
    paidAt:initialParams.get('qrpay_paid_at')||'',
  }:null;
  const initialDraftTab=linkedView==='draft-followups'||initialParams.get('draft_tab')==='followup'?'followup':'all';
  const [page, setPage] = useState(linkedView === 'daily-business-report'?'daily-business-report':linkedView === 'shopee-monitor'?'shopee-monitor':linkedView === 'customer-focus' ? 'customer-focus' : linkedView === 'channel-inbox' ? 'channel-inbox' : linkedView === 'render-templates' ? 'render-templates' : linkedView === 'ai-dashboard' ? 'ai-dashboard' : linkedView === 'marketplace-orders' ? 'marketplace-orders' : linkedOrder ? 'orders' : linkedView === 'pickup-counter' ? 'pickup-counter' : (linkedView === 'customers' || linkedCustomer) ? 'customers' : linkedView === 'qrpay-summary' ? 'qrpay-summary' : ['draft-orders','draft-followups'].includes(linkedView) ? 'draft-orders' : linkedView === 'ai-learning' ? 'ai-learning' : ['create-order','quick-order','manual-order'].includes(linkedView)?'create-order':['openai','orders','shipping','payments','finance','products','stock','acrylic-production','task-workspace','settings','clickup-queue','integrations','whatsapp-control','automation'].includes(linkedView)?linkedView:'dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [inboxOpened, setInboxOpened] = useState(linkedView === 'channel-inbox');
  const [marketplaceSearch,setMarketplaceSearch]=useState(initialParams.get('marketplace_q')?.trim() || '');
  const [aiCustomer,setAiCustomer]=useState<{name:string;phone:string;channel?:string}|null>(null);
  const [aiDraftQuery,setAiDraftQuery]=useState('');
  const [addonParent,setAddonParent]=useState(initialParams.get('addon_parent') || '');
  const [addonPaymentMode,setAddonPaymentMode]=useState(initialParams.get('addon_payment')==='1');
  const [linkedPayment,setLinkedPayment]=useState<LinkedQrPayment|null>(initialPayment);
  const permissions = adminData?.admin?.permissions || [];
  const canManageOpenAI = ['owner','admin'].includes(adminData?.admin?.role || '') || permissions.includes('manage_admins');
  const canManageTemplates = adminData?.admin?.role === 'owner' || permissions.includes('manage_admins');
  const canViewCustomers = permissions.includes('view_customers') || permissions.includes('manage_customers') || permissions.includes('manage_admins');
  const canViewAi = adminData?.admin?.role === 'owner' || canViewCustomers;
  const canViewPickup = canViewCustomers || permissions.includes('verify_payments') || permissions.includes('approve_production');
  const canViewTasks = adminData?.admin?.role === 'owner' || permissions.some(p=>['view_orders','edit_order','approve_production','manage_admins'].includes(p));
  const canViewStock = adminData?.admin?.role === 'owner' || permissions.includes('view_orders') || permissions.includes('approve_production');

  const navigate = (key: string) => {
    if (!window.dispatchEvent(new Event('icetak:before-navigate',{cancelable:true}))) return;
    if (key === 'channel-inbox') setInboxOpened(true);
    setAiCustomer(null);if(key!=='draft-orders')setAiDraftQuery('');
    if (key === 'quick-order' || key === 'manual-order') key = 'create-order';
    setLinkedPayment(null);setAddonParent('');setAddonPaymentMode(false);
    if (key === 'marketplace-orders') setMarketplaceSearch('');
    const url = new URL(window.location.href);
    url.searchParams.delete('addon_parent');url.searchParams.delete('addon_payment');
    if (key !== 'marketplace-orders') url.searchParams.delete('marketplace_q');
    if (key !== 'orders') url.searchParams.delete('order');
    if (key !== 'customers' && key !== 'pickup-counter') url.searchParams.delete('customer');
    if(key==='openai')url.searchParams.set('view','openai');
    else if(key==='automation')url.searchParams.set('view','automation');
    else if(key==='shopee-monitor')url.searchParams.set('view','shopee-monitor');
    else if (key === 'channel-inbox') url.searchParams.set('view','channel-inbox');
    else if (key === 'render-templates') url.searchParams.set('view','render-templates');
    else if (key === 'customer-focus') url.searchParams.set('view','customer-focus');
    else if (key === 'ai-dashboard') url.searchParams.set('view','ai-dashboard');
    else if (key === 'customers') url.searchParams.set('view','customers');
    else if (key === 'marketplace-orders') { url.searchParams.set('view','marketplace-orders'); url.searchParams.delete('marketplace_q'); }
    else if (key === 'pickup-counter') url.searchParams.set('view','pickup-counter');
    else if (key === 'daily-business-report') url.searchParams.set('view',key);
    else if (key === 'qrpay-summary') url.searchParams.set('view','qrpay-summary');
    else if (key === 'draft-orders') url.searchParams.set('view','draft-orders');
    else if (key === 'ai-learning') url.searchParams.set('view','ai-learning');
    else if (key === 'create-order') url.searchParams.set('view','create-order');
    else if (key === 'finance' || key === 'settings' || key === 'products' || key === 'stock' || key === 'acrylic-production' || key === 'task-workspace') url.searchParams.set('view',key);
    else { url.searchParams.delete('view'); url.searchParams.delete('date'); }
    if(key!=='ai-dashboard')url.searchParams.delete('ai_conversation');
    ['qrpay_tx','qrpay_amount','qrpay_phone','qrpay_name','qrpay_paid_at'].forEach((param)=>url.searchParams.delete(param));
    window.history.replaceState({}, '', url);
    setPage(key); setMobileOpen(false);
  };
  const openTarget=()=>{const url=new URL(window.location.href);url.searchParams.set('finance_tab','target-margin');window.history.replaceState({},'',url);navigate('finance')};
  const openAddon=(orderNo:string)=>{
    if (!window.dispatchEvent(new Event('icetak:before-navigate',{cancelable:true}))) return;
    const url=new URL(window.location.href);
    url.search=new URLSearchParams({admin:'v2',view:'create-order',addon_parent:orderNo}).toString();
    window.history.replaceState({},'',url);
    setAddonParent(orderNo);setAddonPaymentMode(false);setLinkedPayment(null);setAiCustomer(null);setPage('create-order');setMobileOpen(false);
  };
  const createOrderFromQrPay=(payment:QrPayCreatePayload, addon=false)=>{
    setAddonParent('');setAddonPaymentMode(addon);
    setLinkedPayment(payment);
    const url=new URL(window.location.href);
    url.searchParams.set('admin','v2');url.searchParams.set('view','create-order');
    url.searchParams.delete('addon_parent');
    if(addon) url.searchParams.set('addon_payment','1'); else url.searchParams.delete('addon_payment');
    url.searchParams.set('qrpay_tx',payment.transactionId);url.searchParams.set('qrpay_amount',String(payment.amount));
    url.searchParams.set('qrpay_phone',payment.phone);url.searchParams.set('qrpay_name',payment.customerName);
    url.searchParams.set('qrpay_paid_at',payment.paidAt);
    url.searchParams.delete('date');url.searchParams.delete('order');url.searchParams.delete('customer');
    window.history.replaceState({},'',url);
    setPage('create-order');setMobileOpen(false);
  };
  const openOrder = (orderNo: string) => {
    if (!window.dispatchEvent(new Event('icetak:before-navigate',{cancelable:true}))) return;
    const url = new URL(window.location.href);
    url.searchParams.set('admin','v2');
    url.searchParams.set('order',orderNo);
    url.searchParams.delete('view');
    url.searchParams.delete('date');
    url.searchParams.delete('customer');
    url.searchParams.delete('marketplace_q');
    ['qrpay_tx','qrpay_amount','qrpay_phone','qrpay_name','qrpay_paid_at'].forEach((param)=>url.searchParams.delete(param));
    window.history.replaceState({},'',url);
    setPage('orders');
  };
  const openMarketplace = (query = '') => {
    if (!window.dispatchEvent(new Event('icetak:before-navigate',{cancelable:true}))) return;
    const url = new URL(window.location.href);
    url.searchParams.set('admin','v2');
    url.searchParams.set('view','marketplace-orders');
    if (query) url.searchParams.set('marketplace_q',query); else url.searchParams.delete('marketplace_q');
    setMarketplaceSearch(query);
    url.searchParams.delete('order'); url.searchParams.delete('customer'); url.searchParams.delete('date');
    window.history.replaceState({},'',url);
    setPage('marketplace-orders'); setMobileOpen(false);
  };
  const openCustomer = (customerId: string) => {
    if (!window.dispatchEvent(new Event('icetak:before-navigate',{cancelable:true}))) return;
    const url = new URL(window.location.href);
    url.searchParams.set('admin','v2'); url.searchParams.set('view','customers'); url.searchParams.set('customer',customerId);
    url.searchParams.delete('order'); url.searchParams.delete('marketplace_q');
    window.history.replaceState({},'',url);
    setPage('customers'); setMobileOpen(false);
  };
  const openPickup = (customerId?: string) => {
    if (!window.dispatchEvent(new Event('icetak:before-navigate',{cancelable:true}))) return;
    const url = new URL(window.location.href);
    url.searchParams.set('admin','v2');
    url.searchParams.set('view','pickup-counter');
    if (customerId) url.searchParams.set('customer',customerId);
    else url.searchParams.delete('customer');
    url.searchParams.delete('order'); url.searchParams.delete('date');
    window.history.replaceState({},'',url);
    setPage('pickup-counter'); setMobileOpen(false);
  };
  const logout = async () => {
    if (!window.dispatchEvent(new Event('icetak:before-navigate',{cancelable:true}))) return;
    await supabase.auth.signOut();
    sessionStorage.removeItem('admin_access_token');
    sessionStorage.removeItem('admin_refresh_token');
    sessionStorage.removeItem('admin_session');
    window.location.assign(`${window.location.pathname}?admin=v2`);
  };

  const info = pageMap[page] || pageMap.dashboard;
  const renderPage = () => {
    switch (page) {
      case 'openai': return canManageOpenAI ? <Suspense fallback={<p>Memuatkan OpenAI…</p>}><OpenAIControl/></Suspense> : <div>Akses admin OpenAI diperlukan.</div>;
      case 'automation': return canViewTasks ? <Suspense fallback={<p>Memuat automation…</p>}><Automation/></Suspense> : <div>Akses automation diperlukan.</div>;
      case 'task-workspace': return canViewTasks ? <Suspense fallback={<p>Memuatkan task…</p>}><TaskWorkspace onOpenOrder={openOrder} onOpenMarketplace={openMarketplace}/></Suspense> : <div>Akses task diperlukan.</div>;
      case 'acrylic-production': return canViewStock ? <Suspense fallback={<p>Memuatkan production…</p>}><AcrylicProduction/></Suspense> : <div>Akses production diperlukan.</div>;
      case 'products': return canViewStock ? <Suspense fallback={<p>Memuatkan produk…</p>}><Products/></Suspense> : <div>Akses produk diperlukan.</div>;
      case 'stock': return canViewStock ? <Suspense fallback={<p>Memuatkan stok…</p>}><Stock/></Suspense> : <div>Akses stok diperlukan.</div>;
      case 'render-templates': return canManageTemplates ? <Suspense fallback={<div style={{padding:24}}>Memuatkan editor template...</div>}><RenderTemplates /></Suspense> : <div style={{padding:24}}>Akses Owner / Manage Admins diperlukan.</div>;
      case 'customer-focus': return canViewAi ? <Suspense fallback={<div style={{padding:24}}>Memuatkan Fokus Customer...</div>}><CustomerFocus onOpenDrafts={query=>{setAiDraftQuery(query);navigate('draft-orders');}} onOpenOrder={openOrder} onOpenMarketplace={openMarketplace} onOpenChat={id=>{navigate('ai-dashboard');const url=new URL(window.location.href);url.searchParams.set('ai_conversation',id);window.history.replaceState({},'',url);}} /></Suspense> : <div style={{padding:24}}>Akses CRM diperlukan.</div>;
      case 'ai-dashboard': return canViewAi||canViewTasks ? <Suspense fallback={<div style={{padding:24}}>Memuatkan AI Dashboard...</div>}><AiDashboard canViewTasks={canViewTasks} canViewChat={canViewAi} onOpenOrder={openOrder} onOpenDrafts={(query='')=>{setAiDraftQuery(query);navigate('draft-orders');}} onCreateDraft={customer=>{navigate('create-order');setLinkedPayment(null);setAiCustomer(customer);}} canCreateDraft={permissions.includes('create_order')||permissions.includes('quick_arrange')} canViewDrafts={permissions.includes('view_finance')} /></Suspense> : <div style={{padding:24}}>Akses CRM diperlukan.</div>;
      case 'dashboard': return <Dashboard canViewFinance={permissions.includes('view_finance')} onOpenTarget={openTarget} onOpenFocus={canViewAi?()=>navigate('customer-focus'):undefined} adminOrders={adminData?.orders} onQuickOrder={() => navigate('create-order')} onOpenOrder={openOrder} />;
      case 'orders': return <Orders permissions={permissions} initialOrder={linkedOrder} onAddon={openAddon} />;
      case 'marketplace-orders': return <MarketplaceOrders key={marketplaceSearch || 'all'} initialSearch={marketplaceSearch} onOpenCustomer={openCustomer} canViewFinance={permissions.includes('view_finance')} canManageFinance={permissions.includes('manage_finance')} canViewDetails={canViewAi} onOpenChat={id=>{navigate('ai-dashboard');const url=new URL(window.location.href);url.searchParams.set('ai_conversation',id);window.history.replaceState({},'',url);}} />;
      case 'customers': return canViewCustomers ? <Customers permissions={permissions} initialCustomer={linkedCustomer} onOpenOrder={openOrder} onOpenPickup={openPickup} /> : <Dashboard canViewFinance={permissions.includes('view_finance')} onOpenTarget={openTarget} onOpenFocus={canViewAi?()=>navigate('customer-focus'):undefined} adminOrders={adminData?.orders} onQuickOrder={() => navigate('create-order')} onOpenOrder={openOrder} />;
      case 'pickup-counter': return canViewPickup ? <Suspense fallback={<div style={{padding:24}}>Loading Pickup Counter...</div>}><PickupCounter permissions={permissions} initialCustomer={linkedCustomer} onOpenOrder={openOrder} onOpenCustomer={openCustomer}/></Suspense> : <Dashboard canViewFinance={permissions.includes('view_finance')} onOpenTarget={openTarget} onOpenFocus={canViewAi?()=>navigate('customer-focus'):undefined} adminOrders={adminData?.orders} onQuickOrder={() => navigate('create-order')} onOpenOrder={openOrder} />;
      case 'create-order': return <Suspense fallback={<div style={{padding:24}}>Loading Create Order...</div>}><CreateOrder key={linkedPayment?.transactionId||addonParent||'new-order'} addonParent={addonParent} addonPaymentMode={addonPaymentMode} permissions={permissions} onOpenOrder={openOrder} onOpenDrafts={()=>navigate('draft-orders')} linkedPayment={linkedPayment} initialCustomer={aiCustomer} /></Suspense>;
      case 'payments': return <Payments onOpenOrder={openOrder} canManage={permissions.includes('verify_payments')} />;
      case 'finance': return permissions.includes('view_finance') ? <Finance canManage={permissions.includes('manage_finance')} onOpenOrder={openOrder} onOpenSettings={()=>{navigate('settings');window.requestAnimationFrame(()=>document.getElementById('material-cost-settings')?.scrollIntoView({block:'start'}));}} /> : <Dashboard canViewFinance={permissions.includes('view_finance')} onOpenTarget={openTarget} onOpenFocus={canViewAi?()=>navigate('customer-focus'):undefined} adminOrders={adminData?.orders} onQuickOrder={() => navigate('create-order')} onOpenOrder={openOrder} />;
      case 'draft-orders': return permissions.includes('view_finance') ? <DraftWorkspace initialQuery={aiDraftQuery} initialTab={aiDraftQuery?'all':initialDraftTab} canManage={permissions.includes('manage_finance')} onOpenOrder={openOrder} onCreateOrder={()=>navigate('create-order')} /> : <Dashboard canViewFinance={permissions.includes('view_finance')} onOpenTarget={openTarget} onOpenFocus={canViewAi?()=>navigate('customer-focus'):undefined} adminOrders={adminData?.orders} onQuickOrder={() => navigate('create-order')} onOpenOrder={openOrder} />;
      case 'daily-business-report': return permissions.includes('view_finance') ? <DailyBusinessReport /> : <Dashboard adminOrders={adminData?.orders} onQuickOrder={() => navigate('create-order')} onOpenOrder={openOrder} />;
      case 'qrpay-summary': return permissions.includes('view_finance') ? <QrPayDailySummary canManage={permissions.includes('manage_finance')} onCreateOrder={permissions.includes('create_order')&&permissions.includes('verify_payments')?createOrderFromQrPay:undefined} onCreateAddon={permissions.includes('create_order')&&permissions.includes('verify_payments')?(p)=>createOrderFromQrPay(p,true):undefined} onOpenOrder={openOrder} /> : <Dashboard canViewFinance={permissions.includes('view_finance')} onOpenTarget={openTarget} onOpenFocus={canViewAi?()=>navigate('customer-focus'):undefined} adminOrders={adminData?.orders} onQuickOrder={() => navigate('create-order')} onOpenOrder={openOrder} />;
      case 'shipping': return <Shipping />;
      case 'clickup-queue': return <ClickUpQueue permissions={permissions} onOpenOrder={openOrder} />;
      case 'whatsapp-control': return <WhatsAppControl />;
      case 'whatsapp-templates': return <WhatsAppTemplates />;
      case 'whatsapp-outbox': return <WhatsAppOutbox />;
      case 'integrations': return <Integrations />;
      case 'staff': return <StaffRoles currentPermissions={permissions} />;
      case 'shopee-monitor': return <Suspense fallback={<p>Memuatkan Shopee Monitor…</p>}><ShopeeOperations/></Suspense>;
      case 'settings': return <>{(adminData?.admin?.role==='owner'||permissions.includes('manage_admins'))&&<SopCompliance/>}<Settings isOwner={adminData?.admin?.role==='owner'} permissions={permissions} onOpenAiLearning={() => navigate('ai-learning')} /></>;
      case 'ai-learning': return permissions.includes('view_finance') || permissions.includes('manage_admins')
        ? <Suspense fallback={<div style={{ padding: 24 }}>Loading AI Learning...</div>}><AiLearningSettings /></Suspense>
        : <Dashboard canViewFinance={permissions.includes('view_finance')} onOpenTarget={openTarget} onOpenFocus={canViewAi?()=>navigate('customer-focus'):undefined} adminOrders={adminData?.orders} onQuickOrder={() => navigate('create-order')} onOpenOrder={openOrder} />;
      default: return <Dashboard canViewFinance={permissions.includes('view_finance')} onOpenTarget={openTarget} onOpenFocus={canViewAi?()=>navigate('customer-focus'):undefined} adminOrders={adminData?.orders} onQuickOrder={() => navigate('create-order')} onOpenOrder={openOrder} />;
    }
  };

  return <div className="app-layout"><Sidebar canManageOpenAI={canManageOpenAI} isOwner={adminData?.admin?.role === 'owner'} canViewTasks={canViewTasks} canViewStock={canViewStock} canManageTemplates={canManageTemplates} active={page} onNavigate={navigate} mobileOpen={mobileOpen} onCloseMobile={()=>setMobileOpen(false)} onLogout={()=>void logout()} canViewFinance={permissions.includes('view_finance')} canViewCustomers={canViewCustomers} canViewAi={canViewAi} canViewPickup={canViewPickup} /><div className="main-content"><Topbar title={info.title} subtitle={info.subtitle} onOpenMobile={()=>setMobileOpen(true)} onOpenInternalOrder={openOrder} onOpenMarketplace={openMarketplace} />{canViewAi&&<StaffQueue/>}<div className="content-area">{inboxOpened && <ChannelInbox active={page === 'channel-inbox'} />}{page !== 'channel-inbox' && renderPage()}</div></div></div>;
}



