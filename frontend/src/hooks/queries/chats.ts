import { useQuery, useQueryClient } from "@tanstack/react-query";
import { chatService } from "@/services/chatService";

export const chatsQueryKeys = {
  all: ["chats"] as const,
  list: () => [...chatsQueryKeys.all, "list"] as const,
};

/**
 * Single cache for chat room lists (rail, invalidations after create/rename/delete/message).
 */
export function useChatsListQuery() {
  return useQuery({
    queryKey: chatsQueryKeys.list(),
    queryFn: () => chatService.list(),
    staleTime: 45_000,
  });
}

export function useInvalidateChatsList() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: chatsQueryKeys.list() });
}
