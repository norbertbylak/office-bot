import {
  useCallback,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent,
} from "react";
import { useTranslation } from "react-i18next";
import type { Decoration } from "#shared/office/progress";
import type { Office } from "#shared/office/team";
import { OfficeStatus } from "./OfficeStatus";
import { floorActivity, type Badge, type FloorActivity } from "../activity";
import type { PetFocus, PickPet } from "../petInteraction";
import { PetHoverCard } from "./PetHoverCard";
import { OfficeScene } from "../scene/OfficeScene";
import { ZoomControls } from "./ZoomControls";
import { officeZoom, type ScreenPoint } from "../camera";

interface DragStart {
  pointerId: number;
  agentId: string | undefined;
  moved: boolean;
  pointer: ScreenPoint;
  pan: ScreenPoint;
}

const arrowPan: Partial<Record<string, ScreenPoint>> = {
  ArrowLeft: { x: -32, y: 0 },
  ArrowRight: { x: 32, y: 0 },
  ArrowUp: { x: 0, y: -32 },
  ArrowDown: { x: 0, y: 32 },
};

const idle = floorActivity([], []);
interface OfficeFloorProps {
  activity?: FloorActivity;
  preview?: Decoration | undefined;
  placed?: readonly Decoration[];
  onSelect?: (badge: Badge) => void;
  office: Office;
  visible?: boolean;
  onOpenChat: (id: string) => void;
}

export function OfficeFloor({
  office,
  visible = true,
  preview,
  placed = [],
  activity = idle,
  onSelect,
  onOpenChat,
}: OfficeFloorProps) {
  const { t } = useTranslation();
  const [zoom, setZoom] = useState(officeZoom.initial);
  const [pan, setPan] = useState<ScreenPoint>({ x: 0, y: 0 });
  const surface = useRef<HTMLDivElement>(null);
  const labels = useRef(new Map<string, HTMLButtonElement>());
  const picker = useRef<PickPet>(null);
  const pointer = useRef<ScreenPoint | null>(null);
  const [hover, setHover] = useState<{
    focus: PetFocus;
    point: ScreenPoint;
    bounds: DOMRect;
    office: Office;
    pan: ScreenPoint;
    zoom: number;
  } | null>(null);
  const [panning, setPanning] = useState(false);
  const drag = useRef<DragStart | null>(null);

  const refreshHover = useCallback(() => {
    const point = pointer.current;
    if (!point || drag.current || !visible) {
      return;
    }
    const bounds = surface.current?.getBoundingClientRect();
    const focus = picker.current?.(point);
    setHover((previous) => {
      // A turning pet can move an ear out from under a stationary pointer.
      if (
        previous?.point === point &&
        previous.office === office &&
        previous.pan === pan &&
        previous.zoom === zoom &&
        previous.bounds.width === bounds?.width &&
        previous.bounds.height === bounds.height
      ) {
        return previous;
      }
      if (!focus || !bounds) {
        return null;
      }

      return { focus, point, bounds, office, pan, zoom };
    });
  }, [visible, office, pan, zoom]);

  function changeZoom(delta: number) {
    setZoom((current) =>
      Math.max(officeZoom.min, Math.min(officeZoom.max, current + delta)),
    );
  }

  function handleWheel({ deltaY }: WheelEvent<HTMLDivElement>) {
    if (deltaY !== 0) {
      changeZoom(deltaY < 0 ? 5 : -5);
    }
  }

  function petAtPointer(point: ScreenPoint) {
    if (
      hover &&
      hover.office === office &&
      hover.pan === pan &&
      hover.zoom === zoom &&
      hover.point.x === point.x &&
      hover.point.y === point.y
    ) {
      return hover.focus.id;
    }

    return picker.current?.(point)?.id;
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) {
      return;
    }

    const point = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      moved: false,
      agentId: petAtPointer(point),
      pointer: { x: event.clientX, y: event.clientY },
      pan,
    };
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    pointer.current =
      event.pointerType === "touch"
        ? null
        : { x: event.clientX, y: event.clientY };
    const start = drag.current;
    if (!start) {
      refreshHover();

      return;
    }

    if (start.pointerId !== event.pointerId) {
      return;
    }

    if ((event.buttons & 1) === 0) {
      endDrag(event);

      return;
    }

    if (!start.moved) {
      if (
        Math.hypot(
          event.clientX - start.pointer.x,
          event.clientY - start.pointer.y,
        ) < 5
      ) {
        return;
      }
      start.moved = true;
      setPanning(true);
      setHover(null);
    }
    setPan({
      x: start.pan.x + event.clientX - start.pointer.x,
      y: start.pan.y + event.clientY - start.pointer.y,
    });
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId === event.pointerId) {
      const start = drag.current;
      drag.current = null;
      setPanning(false);
      if (
        event.type === "pointerup" &&
        !start.moved &&
        start.agentId &&
        Math.hypot(
          event.clientX - start.pointer.x,
          event.clientY - start.pointer.y,
        ) < 5 &&
        petAtPointer({ x: event.clientX, y: event.clientY }) === start.agentId
      ) {
        onOpenChat(start.agentId);
      }
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const delta = arrowPan[event.key];

    if (delta) {
      event.preventDefault();
      setPan((current) => ({
        x: current.x + delta.x,
        y: current.y + delta.y,
      }));
    }
  }

  function resetView() {
    setPan({ x: 0, y: 0 });
    setZoom(officeZoom.initial);
  }

  const hovered =
    visible && hover
      ? office.assignments.find((a) => a.agent.id === hover.focus.id)
      : undefined;

  return (
    <section className="@container relative h-full bg-stage bg-office-light">
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- This two-dimensional viewport accepts both pointer drags and arrow keys. */}
      <div
        ref={surface}
        inert={Boolean(preview)}
        role="application"
        aria-label={t("station.pan")}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- One tab stop lets keyboard users pan the canvas.
        tabIndex={0}
        className={`h-full touch-none overscroll-none select-none focus-visible:outline-offset-[-3px] ${panning ? "cursor-grabbing" : "cursor-pointer"}`}
        onPointerLeave={() => {
          pointer.current = null;
          setHover(null);
        }}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onKeyDown={handleKeyDown}
        onWheel={handleWheel}
      >
        <OfficeScene
          preview={preview}
          placed={placed}
          interaction={{
            signals: activity.signals,
            labels,
            picker,
            focus: hovered ? hover?.focus : undefined,
            refreshHover,
          }}
          visible={visible}
          office={office}
          pan={pan}
          zoom={zoom}
        />
      </div>
      {!preview && visible && onSelect && (
        <OfficeStatus
          assignments={office.assignments}
          activity={activity}
          labels={labels}
          onSelect={onSelect}
          onOpenChat={onOpenChat}
        />
      )}
      {hovered && hover && (
        <PetHoverCard
          badge={activity.badges.get(hovered.agent.id)}
          name={hovered.agent.name}
          jobTitle={hovered.agent.jobTitle}
          point={hover.point}
          bounds={hover.bounds}
        />
      )}
      {!preview && (
        <ZoomControls zoom={zoom} onZoom={changeZoom} onReset={resetView} />
      )}
    </section>
  );
}
