import Image from "next/image";
import Link from "next/link";

export default function Header() {
  return (
    <header className="w-full border-b">
      <div className="flex items-center px-4 py-3">
        <Link href="/" className="inline-flex items-center">
          <Image
            src="/logo.png"
            alt="PlainJisho"
            width={198}
            height={73}
            priority
            className="h-14 w-auto object-contain rounded-[10px]"
          />
        </Link>
      </div>
    </header>
  );
}