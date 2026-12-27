import { Restu, type Mood } from "./art/restu";
import { Bubble } from "./bubble";
import { Logo } from "./logo";

type Props = { title: string; text: string; mood?: Mood; children: React.ReactNode };

// Satu pesan dan satu jalan keluar: keadaan kosong, galat, dan halaman yang tidak ada. Restu sendiri yang menyampaikannya.
export const Message = ({ title, text, mood = "puzzled", children }: Props) => (
  <div className="mx-auto mt-8 w-full max-w-xl md:mt-24 md:flex md:max-w-4xl md:flex-row-reverse md:items-end md:justify-end md:gap-10">
    <Bubble tail="beside" className="w-full px-[min(1.25rem,6vw)] pt-6 pb-7 sm:px-9 sm:pt-8 sm:pb-9 md:mb-16 md:max-w-xl">
      <h1 className="text-2xl font-extrabold @3xs:text-3xl">{title}</h1>
      <p className="mt-3 mb-6 text-lg">{text}</p>
      {children}
    </Bubble>
    <Restu mood={mood} className="mt-7 ml-1 h-48 max-w-full sm:h-60 md:h-96" />
  </div>
);

// Pesannya sendirian sehalaman, di luar konsol.
export const MessagePage = (props: Props) => (
  <main className="@container w-full px-[min(1.25rem,5vw)] pt-4 pb-12 lg:px-8">
    <Logo />
    <Message {...props} />
  </main>
);
