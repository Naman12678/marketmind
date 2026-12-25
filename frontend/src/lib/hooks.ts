import { useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api } from "./api";

export function useTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · MarketMind` : "MarketMind";
  }, [title]);
}

/** Starts a research run and opens its live page. */
export function useStartResearch() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (query: string) => api.startResearch(query),
    onSuccess: ({ run_id }) => {
      void qc.invalidateQueries({ queryKey: ["research"] });
      navigate(`/research/${run_id}`);
    },
  });
}
