import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { LanguageProvider } from "./i18n";
import { StartMenu } from "./start/StartMenu";

document.addEventListener("contextmenu", (e) => {
	if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
});

createRoot(document.getElementById("root") as HTMLElement).render(
	<StrictMode>
		<LanguageProvider>
			<StartMenu />
		</LanguageProvider>
	</StrictMode>
);
