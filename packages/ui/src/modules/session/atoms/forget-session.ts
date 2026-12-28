import { Atom } from "effect/reactivity"
import { sessionAnnotationsOf } from "../../annotation/atoms/list-annotations.ts"
import { dropCheckedFilesOfAtom } from "../../file/atoms/checked-files.ts"
import { committedBases } from "../../file/atoms/committed-base.ts"
import { dropBaseBranchesOf } from "../../file/atoms/list-base-branches.ts"
import { dropSessionEditsAtom } from "../../file/atoms/file-edit.ts"
import { fileScrolls } from "../../file/atoms/file-scroll.ts"
import { shownLines } from "../../file/atoms/shown-lines.ts"
import { isKeyOfSession } from "../../file/rules/file-key.ts"
import { reviewCommentsOf } from "../../review-comment/atoms/list-review-comments.ts"
import { dropSideColumnsAtom } from "../../tab/atoms/get-side-column.ts"
import { dropSubViewsAtom } from "../../tab/atoms/list-sub-views.ts"
import { terminalsOf } from "../../terminal/atoms/watch-terminals.ts"
import {
  tasksOf,
  taskOf,
  taskOutputOf,
  taskShownOf,
  taskStepsOf,
} from "../../transcript/atoms/background-tasks.ts"
import { folds } from "../../transcript/atoms/folds.ts"
import { leftAts, pagings, places, transcriptOf } from "../../transcript/atoms/get-items.ts"
import { pendingApprovalOf, pendingQuestionOf } from "../../transcript/atoms/get-pending-items.ts"
import { jumpToItemOf } from "../../transcript/atoms/jump-to-item.ts"
import { jumpTargets, lights } from "../../transcript/atoms/jump-target.ts"
import { drafts } from "./draft.ts"
import { recallFailures, recallMessageOf, recalls } from "./recall-message.ts"
import { renameFailures } from "./rename-session.ts"
import { sendFailures } from "./send-failure.ts"
import { sendNowFailures } from "./send-now.ts"
import { tellParents } from "./tell-parent.ts"
import { takenUnread } from "./take-unread-messages.ts"
import { withdrawMessageFailures } from "./withdraw-message.ts"
import { workingFolderChoices } from "./working-folder-choice.ts"
import { dialogViews, sheetViews } from "../../view/atoms/overlay-views.ts"

// Frees what the window holds for a session whose tab closed (`keepDraft`) or that is gone.
export const forgetSessionAtom = Atom.fnSync(
  (
    {
      sessionId,
      keepDraft,
      keepUnsaved,
    }: {
      readonly sessionId: string
      // A draft with text stays, for the tab to open with again.
      readonly keepDraft: boolean
      readonly keepUnsaved: boolean
    },
    get,
  ) => {
    const ofSession = (key: string) => key === sessionId
    const draftDropped = !keepDraft || get.registry.get(drafts.of(sessionId)).text === ""
    if (draftDropped) {
      get.set(drafts.drop, ofSession)
      get.set(tellParents.drop, ofSession)
      // Or reopening the tab would put the unread messages in the draft a second time.
      get.set(takenUnread.drop, ofSession)
      // A recall holds the draft typed before it, which ↓ brings back.
      get.set(recalls.drop, ofSession)
    }
    for (const values of [
      sendFailures,
      sendNowFailures,
      renameFailures,
      withdrawMessageFailures,
      recallFailures,
      workingFolderChoices,
      folds,
      jumpTargets,
      lights,
      committedBases,
      pagings,
      places,
      leftAts,
    ])
      get.set(values.drop, ofSession)
    for (const values of [fileScrolls, shownLines, sheetViews, dialogViews])
      get.set(values.drop, (key) => isKeyOfSession(key, sessionId))
    get.set(dropSessionEditsAtom, { sessionId, keepUnsaved })
    sessionAnnotationsOf.drop(ofSession)
    reviewCommentsOf.drop(ofSession)
    terminalsOf.drop(ofSession)
    get.set(dropSubViewsAtom, (key) => isKeyOfSession(key, sessionId))
    get.set(dropSideColumnsAtom, (key) => isKeyOfSession(key, sessionId))
    get.set(dropCheckedFilesOfAtom, sessionId)
    for (const family of [
      transcriptOf,
      tasksOf,
      taskOf,
      taskShownOf,
      taskStepsOf,
      taskOutputOf,
      pendingApprovalOf,
      pendingQuestionOf,
      jumpToItemOf,
      recallMessageOf,
    ])
      family.drop(ofSession)
    dropBaseBranchesOf(sessionId)
  },
)
