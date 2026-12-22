import { createFileRoute,redirect } from '@tanstack/react-router';
import { catalogQuery, familyQuery } from '@/lib/catalog-query';
import { pageHead } from '@/data/demo';
import { SurnamePage,type SurnameTab } from '@/components/ironkarta/surname-page';
import { DataError,DataNotFound } from '@/components/ironkarta/data-boundaries';
// Старый адрес (family-<uuid>, адрес или написание склеенной фамилии: /surname/kisievy, /surname/кисиевы) ведёт 301 на основной:
// ссылки и закладки не ломаются. Название самой фамилии кириллицей (/surname/чшиевы) остаётся как есть.
function oldAddress(slug:string,family:{slug:string;name:string},search:unknown){const s=slug.toLowerCase();if(s!==family.slug&&s!==family.name.toLowerCase()&&!/^family-/.test(family.slug))throw redirect({to:'/surname/$slug',params:{slug:family.slug},search:search as never,statusCode:301});}
export const Route=createFileRoute('/surname/$slug')({
  validateSearch:(s:Record<string,unknown>):{tab?:SurnameTab}=>({tab:s['tab']==='tree'||s['tab']==='villages'||s['tab']==='sources'?s['tab']:'overview'}),
  // Фамилия и каталог грузятся одновременно: иначе страница ждёт их по очереди (useSuspenseQuery в SurnamePage).
  loader:async({context,params,location})=>{const [family]=await Promise.all([context.queryClient.ensureQueryData(familyQuery(params.slug)),context.queryClient.ensureQueryData(catalogQuery("", "places"))]);oldAddress(params.slug,family.family,location.search);return family;},
  head:({loaderData})=>pageHead(loaderData?.family.name??'Фамилия не найдена',loaderData?.cards[0]?.summary??'История фамилии и места, где живут участники Иронкарты.'),
  component:SurnameRoute,errorComponent:DataError,notFoundComponent:DataNotFound,
});
function SurnameRoute(){const {slug}=Route.useParams();const {tab='overview'}=Route.useSearch();const navigate=Route.useNavigate();return <SurnamePage slug={slug} tab={tab} onTab={tab=>void navigate({search:{tab}})}/>;}