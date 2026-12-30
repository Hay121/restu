import { ArrowRight, Check } from "lucide-react";
import type { RefObject } from "react";
import type { GuideStep } from "@/domain/demo/scenarios";
import { Avatar } from "@/ui/avatar";
import { Dialog } from "@/ui/dialog";
import { noteOf } from "./story";

type Props = { ref: RefObject<HTMLDialogElement | null>; stories: GuideStep[]; done: number[]; ownerName: string; onPick: (story: GuideStep) => void };

// Percobaan di luar tiga babaknya, satu baris satu cerita. Wajahnya orang yang akan kamu mainkan.
export const Extras = ({ ref, stories, done, ownerName, onPick }: Props) => (
  <Dialog ref={ref} title="Percobaan lain" note="Urutannya bebas. Pilih satu, lalu lihat apa yang dilakukan Restu.">
    <ul className="-mx-2 -mt-2">
      {stories.map((story) => (
        <li key={story.number} className="border-garis not-first:border-t-[1.5px]">
          <button
            type="button"
            onClick={() => {
              ref.current?.close();
              onPick(story);
            }}
            className="group flex w-full cursor-pointer items-center gap-3.5 rounded-s px-2 py-2.5 text-left hover:bg-air"
          >
            <span className="relative shrink-0">
              <Avatar name={story.customer ?? ownerName} />
              {done.includes(story.number) && (
                <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-tinta text-kertas ring-2 ring-kertas">
                  <Check size={12} strokeWidth={3.4} aria-hidden />
                </span>
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">
                {story.title}
                {done.includes(story.number) && <span className="sr-only">, sudah dicoba</span>}
              </span>
              <span className="block text-sm text-tinta-2">{noteOf(story)}</span>
            </span>
            <ArrowRight size={20} strokeWidth={2.2} className="shrink-0 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  </Dialog>
);
