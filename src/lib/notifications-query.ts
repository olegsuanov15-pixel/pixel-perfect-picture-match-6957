import { queryOptions } from "@tanstack/react-query";
import { getNotifications } from "./notifications.functions";

/** Модерация для колокольчика; обновляется раз в минуту, как и входящие. */
export const notificationsQuery = () =>
  queryOptions({ queryKey: ["notifications"], queryFn: () => getNotifications(), refetchInterval: 60000 });
