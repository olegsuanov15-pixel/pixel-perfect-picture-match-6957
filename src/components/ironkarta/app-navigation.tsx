import { Link,useLocation } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useEffect,useState } from 'react';
import { bellCount,bellSeenKey,newCount,shortWhen } from '@/lib/kabinet';
import { notificationsQuery } from '@/lib/notifications-query';
import { familyGenitive } from '@/lib/rodoslovnaya';
import { DropdownMenu,DropdownMenuContent,DropdownMenuItem,DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Bell,Map,Library,BookOpen,UserRound } from 'lucide-react';
import { useParticipant } from '@/hooks/use-participant';
import { inboxQuery } from '@/lib/messaging-query';
import { Button } from '@/components/ui/button';
/**
 * Колокольчик: новые входящие, решения модерации по своим отметкам и историям, админу — очередь проверки.
 * Красная цифра только когда есть новое. Открыли список — решения модерации просмотрены; точки гаснут после закрытия.
 */
export function NotificationBell(){
  const {user,ready}=useParticipant();
  const {data:inbox}=useQuery({...inboxQuery(),enabled:Boolean(user)});
  const {data:notes}=useQuery({...notificationsQuery(),enabled:Boolean(user)});
  const [seenAt,setSeenAt]=useState<string|null>(null);
  useEffect(()=>{if(user)setSeenAt(localStorage.getItem(bellSeenKey(user.id)));},[user?.id]);
  if(!ready)return <Button size="icon" variant="ghost" className="notification-bell" aria-label="Уведомления" disabled><Bell/></Button>;
  if(!user)return <Button asChild size="icon" variant="ghost" className="notification-bell" aria-label="Уведомления"><Link to="/auth" search={{returnTo:'/messages'}}><Bell/></Link></Button>;
  const messages=newCount(inbox,user.id);
  const events=notes?.events??[];
  const pending=notes?.pending??null;
  const fresh=events.filter(event=>!seenAt||event.at>seenAt);
  const total=bellCount(messages,events,seenAt,pending);
  const queue=pending?[pending.marks&&`отметки: ${pending.marks}`,pending.stories&&`истории: ${pending.stories}`,pending.reports&&`жалобы: ${pending.reports}`,pending.support&&`поддержка: ${pending.support}`].filter(Boolean).join(', '):'';
  function opened(open:boolean){if(!user)return;if(open){localStorage.setItem(bellSeenKey(user.id),new Date().toISOString());return;}setSeenAt(localStorage.getItem(bellSeenKey(user.id)));}
  const shown=events.slice(0,6);
  return <DropdownMenu onOpenChange={opened}><DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="notification-bell" aria-label={total?`Уведомления: новых ${total}`:'Уведомления'}><Bell/>{total>0&&<span className="unread-dot">{total}</span>}</Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="bell-menu">
      {messages>0&&<DropdownMenuItem asChild><Link to="/messages" className="bell-item is-new"><strong>Новые сообщения и запросы: {messages}</strong><small>Ответить можно в «Моём роде» или в сообщениях</small></Link></DropdownMenuItem>}
      {queue&&<DropdownMenuItem asChild><Link to="/admin" className="bell-item is-new"><strong>Ждут проверки: {queue}</strong><small>Админка</small></Link></DropdownMenuItem>}
      {shown.map(event=>{const isNew=fresh.includes(event)||(event.kind==='support'&&event.status==='unread');if(event.kind==='support')return <DropdownMenuItem key={event.id} asChild><Link to="/support" className={isNew?'bell-item is-new':'bell-item'}><strong>Поддержка ответила на ваше обращение</strong><small>{['Мои обращения',shortWhen(event.at)].join(' · ')}</small></Link></DropdownMenuItem>;const text=event.kind==='mark'?`Отметка «${event.place}» ${event.status==='approved'?'одобрена и показана на карте':'отклонена'}`:`История о роде ${event.family?familyGenitive(event.family.name):''} ${event.status==='accepted'?'принята':'отклонена'}`;return <DropdownMenuItem key={event.id} asChild>{event.kind==='story'&&event.family?<Link to="/surname/$slug" params={{slug:event.family.slug}} className={isNew?'bell-item is-new':'bell-item'}><strong>{text}</strong><small>{shortWhen(event.at)}</small></Link>:<Link to="/profile" className={isNew?'bell-item is-new':'bell-item'}><strong>{text}</strong><small>{[event.note&&`Комментарий: ${event.note}`,shortWhen(event.at)].filter(Boolean).join(' · ')}</small></Link>}</DropdownMenuItem>;})}
      {!messages&&!queue&&!shown.length&&<p className="bell-empty">Нового нет</p>}
    </DropdownMenuContent></DropdownMenu>;
}
export function BottomNavigation(){const {user}=useParticipant();const {pathname}=useLocation();const {data}=useQuery({...inboxQuery(),enabled:Boolean(user)});const unread=newCount(data,user?.id);const items=[{to:'/' as const,label:'Карта',icon:Map,active:pathname==='/'||pathname.startsWith('/village')},{to:'/catalog' as const,label:'Каталог',icon:Library,active:pathname==='/catalog'||pathname.startsWith('/surname')||pathname.startsWith('/family')},{to:'/stories' as const,label:'История',icon:BookOpen,active:pathname==='/stories'},{to:'/profile' as const,label:'Мой род',icon:UserRound,active:['/profile','/auth','/messages','/admin'].includes(pathname)}];return <nav className="bottom-navigation" aria-label="Нижнее меню">{items.map(i=><Link key={i.label} to={i.to} className={i.active?'is-active':''}><span className="relative"><i.icon size={22}/>{i.to==='/profile'&&unread>0&&<span className="unread-dot">{unread}</span>}</span><span>{i.label}</span></Link>)}</nav>;}