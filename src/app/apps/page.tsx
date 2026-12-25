import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SITE_URL } from "@/lib/site";

const APPS = [
  { name: "planet", href: "/planet", description: "plan it. trips, on a map." },
];

export default function AppsPage() {
  return (
    <div className="py-12 w-full flex flex-col justify-center items-center">
      <div className="md:w-3/5 w-4/5 flex flex-col gap-4">
        <PageHeader>
          <a className="hover:underline" href={SITE_URL}>
            home
          </a>{" "}
          / <span className="text-orange-600 dark:text-orange-300">apps</span>
        </PageHeader>
        <ul className="relative -left-5 mt-4 flex flex-col gap-4">
          {APPS.map((app) => (
            <li key={app.name}>
              <Link
                className="text-indigo-600 underline-offset-4 hover:underline dark:text-indigo-300"
                href={app.href}
              >
                [{app.name}]
              </Link>
              <p className="mt-1 text-sm text-muted">{app.description}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
