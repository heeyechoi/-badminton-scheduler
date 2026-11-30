import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { useAppStore } from "../../store/useAppStore";
import { formatClockTime } from "../../lib/time";
import { removeGameRequest } from "../../lib/gameRequests";
import { requestBlockers, reservedPlayerIds } from "../../store/selectors";
import "./RequestInboxModal.css";

export function RequestInboxModal({ requests, onClose }) {
  const players = useAppStore((s) => s.players);
  const queueOrder = useAppStore((s) => s.queueOrder);
  const gamesById = useAppStore((s) => s.gamesById);
  const loadBuilderFromRequest = useAppStore((s) => s.loadBuilderFromRequest);
  const reserved = reservedPlayerIds(queueOrder, gamesById);
  const memberIds = (req) => [req.fromId, ...(req.withIds ?? [])];
  const byId = new Map(players.map((p) => [p.id, p]));
  const name = (id) => byId.get(id)?.name ?? "(삭제된 선수)";

  // 수락 is only enabled when nobody in the request is resting or already
  // queued, so the request is never consumed without landing in the builder.
  const accept = (req) => {
    if (loadBuilderFromRequest(memberIds(req)).length) return;
    removeGameRequest(req.fromId);
    useAppStore.setState({
      toast: "수동매칭에 넣었어요. 확인 후 등록해주세요",
    });
    onClose();
  };

  return (
    <Modal title="게임 요청함" onClose={onClose} width={480}>
      {requests.length === 0 ? (
        <p className="inbox-empty">받은 요청이 없어요.</p>
      ) : (
        <ul className="inbox-list">
          {requests.map((req) => {
            const blocked = requestBlockers(memberIds(req), players, reserved);
            return (
              <li key={req.fromId} className="inbox-item">
                <div className="inbox-text">
                  <span className="inbox-time">
                    {formatClockTime(req.createdAt, { withSeconds: false })}
                  </span>
                  <span>
                    <strong>{name(req.fromId)}</strong> 님이{" "}
                    <strong>{(req.withIds ?? []).map(name).join(", ")}</strong>{" "}
                    님과 게임하고 싶어해요
                  </span>
                </div>
                {blocked.length > 0 && (
                  <p className="inbox-blocked">
                    {blocked.map((b) => `${b.name}(${b.reason})`).join(", ")} —
                    모두 가능해지면 수락할 수 있어요
                  </p>
                )}
                <div className="inbox-actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => removeGameRequest(req.fromId)}
                  >
                    거절
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => accept(req)}
                    disabled={blocked.length > 0}
                  >
                    수락
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
