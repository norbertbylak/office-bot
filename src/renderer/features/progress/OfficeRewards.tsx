import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Popover, Tabs } from "radix-ui";
import { Check, Eye, ShoppingBag, X } from "lucide-react";
import {
  catalog,
  firstDay,
  prices,
  type Decoration,
  type FirstStep,
  type Progress,
  type ProgressCommand,
} from "#shared/office/progress";
import { Preview } from "./shop/Preview";
import { PetPortrait } from "../../shared/avatars/PetPortrait";
import { DecorationArt } from "./shop/DecorationArt";
import { Guide, Challenges } from "./Guide";
import { StarCount } from "./StarCount";

interface RewardsProps {
  progress: Progress;
  name: string;
  avatar: number;
  canReview: boolean;
  onStart: (step: FirstStep) => void;
  preview: Decoration | undefined;
  onPreview: (item: Decoration | undefined) => void;
}

const tabs = ["first", "shop", "extras"] as const;

export function OfficeRewards({
  progress,
  name,
  avatar,
  onStart,
  canReview,
  preview,
  onPreview,
}: RewardsProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const count = firstDay.filter((goal) =>
    progress.completed.includes(goal),
  ).length;
  const guide = count < firstDay.length && !progress.dismissed;
  const [tab, setTab] = useState<string>(guide ? "first" : "shop");

  async function submit(command: ProgressCommand) {
    setError(false);
    setBusy(true);
    try {
      await window.officeBot.changeProgress(command);
      onPreview(undefined);
      setOpen(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const cancel = () => {
    onPreview(undefined);
    setError(false);
    setOpen(true);
  };
  if (preview) {
    return (
      <Preview
        progress={progress}
        preview={preview}
        busy={busy}
        error={error}
        cancel={cancel}
        submit={submit}
      />
    );
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        setError(false);
      }}
    >
      <Popover.Trigger
        aria-label={t("perks.title", { balance: String(progress.balance) })}
        className="absolute top-4 right-4 flex h-9 max-w-[40%] items-center gap-2 rounded-full border border-line bg-panel/95 px-3 text-xs hover:bg-raised"
      >
        {guide && (
          <>
            <PetPortrait
              index={avatar}
              className="-ml-2 hidden size-7 @md:block"
            />
            <span className="hidden truncate @xl:block">
              {t("perks.first")}
            </span>
            <span className="border-r border-line pr-2 text-muted">
              {count}/{firstDay.length}
            </span>
          </>
        )}
        <span
          key={progress.balance}
          className="motion-safe:animate-star-pop inline-flex"
        >
          <StarCount value={progress.balance} />
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={10}
          collisionPadding={14}
          aria-label={t("perks.title", { balance: String(progress.balance) })}
          className="z-40 max-h-[85vh] w-[378px] max-w-[92vw] overflow-auto rounded-3xl border border-line bg-panel p-4 text-[13px] shadow-2xl scrollbar-none"
        >
          <header className="mb-4 flex items-center gap-2 px-1">
            <h2 className="flex-1 text-base font-semibold">
              {t("perks.home")}
            </h2>
            <StarCount value={progress.balance} />
            <Popover.Close
              className="rounded-full p-1 text-muted hover:bg-hover hover:text-ink"
              aria-label={t("perks.close")}
            >
              <X size={16} />
            </Popover.Close>
          </header>
          <Tabs.Root value={tab} onValueChange={setTab}>
            <Tabs.List className="mb-4 flex rounded-xl bg-stage p-1">
              {tabs.map((key) => (
                <Tabs.Trigger
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium text-muted data-[state=active]:bg-hover data-[state=active]:text-ink"
                  key={key}
                  value={key}
                >
                  {key === "shop" && <ShoppingBag size={13} />}
                  {t(`perks.${key}`)}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            <Tabs.Content value="first">
              <Guide
                name={name}
                avatar={avatar}
                progress={progress}
                canReview={canReview}
                onDismiss={() => {
                  setTab("shop");
                  void submit({ type: "dismiss" });
                }}
                onStart={(step) => {
                  setOpen(false);
                  onStart(step);
                }}
              />
            </Tabs.Content>
            <Tabs.Content value="shop">
              <p className="mb-3 flex items-center gap-1.5 px-1 text-xs text-muted">
                <Eye size={14} />
                {t("perks.preview")}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {catalog.map((item) => (
                  <button
                    type="button"
                    key={item}
                    className="group flex flex-col items-center gap-1.5 rounded-2xl border border-transparent bg-raised px-1 py-3 hover:border-honey/30 hover:bg-hover"
                    onClick={() => {
                      setOpen(false);
                      onPreview(item);
                    }}
                  >
                    <DecorationArt item={item} />
                    <span className="font-medium">
                      {t(`perks.items.${item}`)}
                    </span>
                    <span className="flex h-5 items-center gap-1 text-xs text-muted">
                      {progress.placed.includes(item) && (
                        <>
                          <Check size={13} className="text-usage" />
                          {t("perks.inRoom")}
                        </>
                      )}
                      {progress.owned.includes(item) &&
                        !progress.placed.includes(item) &&
                        t("perks.owned")}
                      {!progress.owned.includes(item) && (
                        <StarCount value={prices[item]} />
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </Tabs.Content>
            <Tabs.Content value="extras">
              <Challenges progress={progress} />
            </Tabs.Content>
          </Tabs.Root>
          {error && (
            <p role="alert" className="text-xs text-coral">
              {t("live.storageError")}
            </p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
