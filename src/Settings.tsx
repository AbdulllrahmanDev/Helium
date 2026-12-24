import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { LanguageProvider } from "./i18n";
import { SettingsWindow } from "./settings/window/SettingsWindow";

createRoot(document.getElementById("root") as HTMLElement).render(
	<StrictMode>
		<LanguageProvider>
			<SettingsWindow />
		</LanguageProvider>
	</StrictMode>
);
