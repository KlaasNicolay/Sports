import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import type { Me } from "../../shared/types";
import { ApiError, api } from "./api";
import { nativeInfo, onNative, postNative } from "./native";

const MeContext = createContext<Me | null>(null);

/** De ingelogde gebruiker. Alleen te gebruiken binnen het ingelogde deel van de app. */
export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe buiten AuthGate");
  return me;
}

export function useLogout() {
  const qc = useQueryClient();
  return async () => {
    await api.logout().catch(() => undefined);
    postNative({ type: "logout" });
    qc.setQueryData(["me"], null);
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
  };
}

export function AuthGate({ login, children }: { login: ReactNode; children: ReactNode }) {
  const qc = useQueryClient();
  const { data: me, isPending, error, refetch } = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api.me();
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

  // In de iPhone-app: geef de native kant een eigen token voor Health en de Watch.
  useEffect(() => {
    const native = nativeInfo();
    if (!me || !native) return;
    if (native.hasToken && native.userId === me.id) return;
    let cancelled = false;
    api
      .deviceToken("ios")
      .then((token) => {
        if (cancelled) return;
        postNative({ type: "token", token, userId: me.id });
        native.hasToken = true;
        native.userId = me.id;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [me]);

  // De iPhone-app meldt het als hartslag en calorieën uit Health zijn toegevoegd.
  useEffect(
    () =>
      onNative((msg) => {
        if (msg.type === "sessionUpdated") void qc.invalidateQueries();
      }),
    [qc],
  );

  if (isPending) return <div className="splash" aria-busy="true" />;
  if (error) {
    return (
      <div className="splash">
        <p>{error.message}</p>
        <button className="btn" onClick={() => refetch()}>
          Opnieuw proberen
        </button>
      </div>
    );
  }
  if (!me) return <>{login}</>;
  return <MeContext.Provider value={me}>{children}</MeContext.Provider>;
}
