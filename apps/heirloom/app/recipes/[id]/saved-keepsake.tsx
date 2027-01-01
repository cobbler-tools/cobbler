"use client";

// A saved page on the keepsake screen. Template-agnostic.
// 1. Rebuild each stored document against the template's fields: stored data is untrusted
//    here too (see `fromSavedFields`). Each document keeps its library id.
// 2. Show the keepsake with the original image from the owner-checked image route.
// 3. Auto-save every change, with the page version (see use-auto-save.ts). After a
//    conflict, "Reload" loads the latest version of this page.
// 4. Warn before leaving only while something is unsaved.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DEFAULT_KEEPSAKE_STYLE, KEEPSAKE_STYLES, type KeepsakeStyleId } from "../../../lib/keepsake-styles";
import type { SavedPageData } from "../../../lib/library";
import { fromSavedFields, savedLanguage, type ReviewDocument } from "../../../lib/review";
import { getTemplate } from "../../../lib/templates";
import { KeepsakeScreen } from "../../keepsake-screen";
import { savedPageControls, useAutoSave, useLeaveWarning, type SavedPage } from "../../use-auto-save";

// The page as loaded, in the shape the screen and auto-save work with.
export function toSavedPage(page: SavedPageData): SavedPage {
  const fields = getTemplate(page.template)?.fields ?? [];
  const documents: ReviewDocument[] = page.recipes.map((recipe) => ({
    id: recipe.id,
    source: { pageId: page.pageId, position: recipe.position },
    language: savedLanguage(recipe.language),
    ...fromSavedFields(fields, recipe.fields),
  }));
  const style = KEEPSAKE_STYLES.find((candidate) => candidate.id === page.layout);
  return {
    pageId: page.pageId,
    version: page.version,
    // Loaded documents already carry their library ids.
    recipeIds: Object.fromEntries(documents.map((document) => [document.id, document.id])),
    documents,
    styleId: style?.id ?? DEFAULT_KEEPSAKE_STYLE,
  };
}

export function SavedKeepsake({ page, focusRecipeId }: { page: SavedPageData; focusRecipeId: string }) {
  const router = useRouter();
  const template = getTemplate(page.template);
  // What the library holds, as far as this tab knows; then what is on screen.
  const [saved, setSaved] = useState<SavedPage>(() => toSavedPage(page));
  const [documents, setDocuments] = useState<ReviewDocument[]>(saved.documents);
  const [styleId, setStyleId] = useState<KeepsakeStyleId>(saved.styleId);

  const autoSave = useAutoSave(saved, documents, styleId, setSaved);
  useLeaveWarning(autoSave.unsaved && autoSave.state !== "conflict");

  if (!template) return <p role="alert">This kind of page can&apos;t be opened here.</p>;

  function leave() {
    const lose = autoSave.unsaved && autoSave.state !== "conflict";
    if (lose && !window.confirm("Your latest changes aren't saved yet and will be lost. Leave anyway?")) return;
    router.push("/recipes");
  }

  return (
    <section className="picker" aria-label="Saved keepsake">
      <KeepsakeScreen
        Layout={template.Layout}
        fields={template.fields}
        documents={documents}
        nouns={template.multiple ?? { one: "document", many: "documents" }}
        words={template.words}
        onChange={setDocuments}
        imageUrl={`/api/library/pages/${page.pageId}/image`}
        imageName={page.imageName || "saved page"}
        styleId={styleId}
        onStyleChange={setStyleId}
        save={{
          saved: true,
          busy: false,
          onSave: () => {},
          ...savedPageControls(autoSave, () => window.location.reload()),
        }}
        onChooseAnother={leave}
        leaveLabel="Back to my recipes"
        focusDocumentId={focusRecipeId}
        joinedIds={page.recipes.filter((recipe) => recipe.partOf !== null).map((recipe) => recipe.id)}
      />
    </section>
  );
}
