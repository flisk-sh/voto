import { createContext } from "react";

/** A phone, judged from the User-Agent, so the server-rendered page already has the phone layout and a phone without script gets the menu (R32). */
export const isPhone = (userAgent: string | null) => /Mobi|iPhone|iPod/i.test(userAgent ?? "");
/** Whether the page is first drawn for a phone: the server decides, and the browser repeats it for hydration (it is sent with the page data). */
export const DeviceHint = createContext(false);
