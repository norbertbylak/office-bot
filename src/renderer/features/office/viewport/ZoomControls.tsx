import { Toolbar } from "radix-ui";
import { Minus, Plus, Scan } from "lucide-react";
import { useTranslation } from "react-i18next";
import { IconButton } from "../../../ui/Controls";
import { officeZoom } from "../camera";

interface ZoomControlsProps {
  zoom: number;
  onZoom: (delta: number) => void;
  onReset: () => void;
}

export function ZoomControls({ zoom, onZoom, onReset }: ZoomControlsProps) {
  const { t } = useTranslation();

  return (
    <Toolbar.Root
      aria-label={t("station.floor")}
      className="absolute bottom-4 left-4 flex items-center rounded-xl border border-line bg-panel/95 p-1 shadow-lg"
    >
      <Toolbar.Button asChild disabled={zoom <= officeZoom.min}>
        <IconButton label={t("station.zoomOut")} onClick={() => onZoom(-10)}>
          <Minus />
        </IconButton>
      </Toolbar.Button>
      <output className="w-10 text-center text-xs tabular-nums text-muted">
        {zoom}%
      </output>
      <Toolbar.Button asChild disabled={zoom >= officeZoom.max}>
        <IconButton label={t("station.zoomIn")} onClick={() => onZoom(10)}>
          <Plus />
        </IconButton>
      </Toolbar.Button>
      <Toolbar.Separator className="mx-1 h-4 w-px bg-line" />
      <Toolbar.Button asChild>
        <IconButton label={t("station.reset")} onClick={onReset}>
          <Scan />
        </IconButton>
      </Toolbar.Button>
    </Toolbar.Root>
  );
}
