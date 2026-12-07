import { createFileRoute,redirect } from '@tanstack/react-router';
import { catalogQuery, familyQuery } from '@/lib/catalog-query';
import { pageHead } from '@/data/demo';
import { SurnamePage,type SurnameTab } from '@/components/ironkarta/surname-page';
import { DataError,DataNotFound } from '@/components/ironkarta/data-boundaries';
// Старый адрес фамилии (family-<uuid>) после того, как ей дали нормальный, ведёт на новый: ссылки и закладки не ломаются.
function oldAddress(slug:string,current:string,search:unknown){if(slug!==current&&/^family-[0-9a-f-]{36}$/.test(slug)&&!/^family-/.test(current))throw redirect({to:'/surname/$slug',params:{slug:current},search:search as never,statusCode:301});}
export const Route=createFileRoute('/surname/$slug')({
  validateSearch:(s:Record<string,unknown>):{tab?:SurnameTab}=>({tab:s['tab']==='tree'||s['tab']==='villages'||s['tab']==='sources'?s['tab']:'overview'}),
  // Фамилия и каталог грузятся одновременно: иначе страница ждёт их по очереди (useSuspenseQuery в SurnamePage).
  loader:async({context,params,location})=>{const [family]=await Promise.all([context.queryClient.ensureQueryData(familyQuery(params.slug)),context.queryClient.ensureQueryData(catalogQuery())]);oldAddress(params.slug,family.family.slug,location.search);return family;},
  head:({loaderData})=>pageHead(loaderData?.family.name??'Фамилия не найдена',loaderData?.cards[0]?.summary??'История фамилии и места, где живут участники Иронкарты.'),
  component:SurnameRoute,errorComponent:DataError,notFoundComponent:DataNotFound,
});
function SurnameRoute(){const {slug}=Route.useParams();const {tab='overview'}=Route.useSearch();const navigate=Route.useNavigate();return <SurnamePage slug={slug} tab={tab} onTab={tab=>void navigate({search:{tab}})}/>;}