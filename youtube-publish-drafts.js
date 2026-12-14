(() => {
    // -----------------------------------------------------------------
    // CONFIG (you're safe to edit this)
    // -----------------------------------------------------------------
    // ~ GLOBAL CONFIG
    // -----------------------------------------------------------------
    const MODE = 'publish_drafts'; // 'publish_drafts' / 'sort_playlist'; edits only draft rows on this page
    const DEBUG_MODE = true; // true / false, enable for more context
    // -----------------------------------------------------------------
    // ~ PUBLISH CONFIG
    // -----------------------------------------------------------------
    const MADE_FOR_KIDS = false; // true / false; this also changes each draft's audience setting
    const VISIBILITY = 'Unlisted'; // 'Public' / 'Private' / 'Unlisted'
    // -----------------------------------------------------------------
    // ~ SORT PLAYLIST CONFIG
    // -----------------------------------------------------------------
    const SORTING_KEY = (one, other) => {
        return one.name.localeCompare(other.name, undefined, {numeric: true, sensitivity: 'base'});
    };
    // END OF CONFIG (not safe to edit stuff below)
    // -----------------------------------------------------------------

    // Art by Joan G. Stark
    // .'"'.        ___,,,___        .'``.
    // : (\  `."""         """'  /) ;
    //  :  \                         `./  .'
    //   `.                            :.'
    //     /        _         _        \
    //    |         0}       {0         |
    //    |         /         \         |
    //    |        /           \        |
    //     \     |      .-.      |     /
    //      `.   | . . /   \ . . |   .'
    //        `-._\.'.(     ).'./_.-'
    //            `\'  `._.'  '/'
    //              `. --'-- .'
    //                `-...-'

    // ----------------------------------
    // COMMON STUFF
    // ----------------------------------
    const TIMEOUT_STEP_MS = 20;
    const DEFAULT_ELEMENT_TIMEOUT_MS = 10000;

    function debugLog(...args) {
        if (!DEBUG_MODE) {
            return;
        }
        console.debug(...args);
    }

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    async function waitForElement(selector, baseEl, timeoutMs) {
        if (timeoutMs === undefined) {
            timeoutMs = DEFAULT_ELEMENT_TIMEOUT_MS;
        }
        if (baseEl === undefined) {
            baseEl = document;
        }
        let timeout = timeoutMs;
        while (timeout > 0) {
            let element = baseEl.querySelector(selector);
            if (element !== null) {
                return element;
            }
            await sleep(TIMEOUT_STEP_MS);
            timeout -= TIMEOUT_STEP_MS;
        }
        debugLog(`could not find ${selector} inside`, baseEl);
        return null;
    }

    function isVisible(element) {
        return !!(element && element.isConnected && element.getClientRects().length &&
            getComputedStyle(element).visibility !== 'hidden' &&
            element.getAttribute('aria-hidden') !== 'true');
    }

    function click(element) {
        if (!element || typeof element.click !== 'function') {
            throw new Error('A YouTube Studio control was not found. Stop and check the current page.');
        }
        element.click();
        debugLog(element, 'clicked');
    }

    // ----------------------------------
    // PUBLISH STUFF
    // ----------------------------------
    // SELECTORS
    // ---------
    const VIDEO_ROW_SELECTOR = 'ytcp-video-row';
    const DRAFT_MODAL_SELECTOR = '.style-scope.ytcp-uploads-dialog';
    const DRAFT_BUTTON_SELECTOR = '.edit-draft-button';
    const MADE_FOR_KIDS_SELECTOR = '#made-for-kids-group';
    const RADIO_BUTTON_SELECTOR = 'tp-yt-paper-radio-button';
    const VISIBILITY_STEPPER_SELECTOR = '#step-badge-3';
    const VISIBILITY_PAPER_BUTTONS_SELECTOR = 'tp-yt-paper-radio-group';
    const SAVE_BUTTON_SELECTOR = '#done-button';
    const DIALOG_SELECTOR =
        'ytcp-dialog.ytcp-video-share-dialog > tp-yt-paper-dialog, ' +
        'ytcp-video-share-dialog tp-yt-paper-dialog, ' +
        'ytcp-video-share-dialog, ytcp-dialog.ytcp-video-share-dialog';
    const DIALOG_CLOSE_BUTTON_SELECTOR =
        '#close-button, [aria-label="Close"], [title="Close"], ' +
        'ytcp-icon-button[icon="close"], tp-yt-paper-icon-button[icon="close"]';

    function visibleShareDialog() {
        const candidates = [...document.querySelectorAll(DIALOG_SELECTOR)];
        return candidates.find((el) => el.matches('tp-yt-paper-dialog') && isVisible(el)) ||
            candidates.find(isVisible) || null;
    }

    class SuccessDialog {
        constructor(raw) {
            this.raw = raw;
        }

        async closeDialogButton() {
            const candidate = await waitForElement(DIALOG_CLOSE_BUTTON_SELECTOR, this.raw, 3000);
            return candidate && (candidate.closest(
                'ytcp-icon-button, tp-yt-paper-icon-button, ytcp-button, button'
            ) || candidate);
        }

        async close() {
            const button = await this.closeDialogButton();
            if (!button) {
                throw new Error('Video saved, but the share dialog has no recognizable Close button. Close it manually before continuing.');
            }
            click(button);
            await sleep(200);
            if (isVisible(this.raw)) {
                throw new Error('Video saved, but the share dialog did not close. Close it manually before continuing.');
            }
            debugLog('closed');
        }
    }

    class VisibilityModal {
        constructor(raw) {
            this.raw = raw;
        }

        async radioButtonGroup() {
            return await waitForElement(VISIBILITY_PAPER_BUTTONS_SELECTOR, this.raw);
        }

        async visibilityRadioButton() {
            const group = await this.radioButtonGroup();
            if (!group) throw new Error('Visibility options were not found. No video was saved.');
            const buttons = [...group.querySelectorAll(RADIO_BUTTON_SELECTOR)];
            const matches = buttons.filter((button) => {
                const label = [button.getAttribute('aria-label'), button.getAttribute('name'),
                    button.textContent].filter(Boolean).join(' ');
                return label.toLowerCase().includes(VISIBILITY.toLowerCase());
            });
            if (matches.length !== 1) {
                throw new Error(`Could not uniquely identify the ${VISIBILITY} option. No video was saved.`);
            }
            return matches[0];
        }

        async setVisibility() {
            click(await this.visibilityRadioButton());
            debugLog(`visibility set to ${VISIBILITY}`);
            await sleep(50);
        }

        async saveButton() {
            return await waitForElement(SAVE_BUTTON_SELECTOR, this.raw);
        }

        async waitForSaveResult() {
            const deadline = Date.now() + 30000;
            while (Date.now() < deadline) {
                const dialog = visibleShareDialog();
                if (dialog) return dialog;

                // YouTube does not always show a share dialog. A dismissed upload
                // editor is the other observable success outcome.
                if (!isVisible(this.raw)) {
                    await sleep(300); // Allow a delayed share dialog to appear.
                    return visibleShareDialog();
                }
                await sleep(100);
            }
            throw new Error('Save was not confirmed within 30 seconds. Check this video in YouTube Studio before rerunning.');
        }

        async save() {
            const button = await this.saveButton();
            if (!isVisible(this.raw)) {
                throw new Error('The upload editor is not visible. Save was not attempted.');
            }
            click(button);
            const dialogElement = await this.waitForSaveResult();
            debugLog('saved');
            return dialogElement ? new SuccessDialog(dialogElement) : null;
        }
    }

    class DraftModal {
        constructor(raw) {
            this.raw = raw;
        }

        async madeForKidsToggle() {
            return await waitForElement(MADE_FOR_KIDS_SELECTOR, this.raw);
        }

        async madeForKidsPaperButton() {
            const nthChild = MADE_FOR_KIDS ? 1 : 2;
            return await waitForElement(`${RADIO_BUTTON_SELECTOR}:nth-child(${nthChild})`, this.raw);
        }

        async selectMadeForKids() {
            click(await this.madeForKidsPaperButton());
            await sleep(50);
            debugLog(`"Made for kids" set as ${MADE_FOR_KIDS}`);
        }

        async visibilityStepper() {
            return await waitForElement(VISIBILITY_STEPPER_SELECTOR, this.raw);
        }

        async goToVisibility() {
            debugLog('going to Visibility');
            await sleep(50);
            click(await this.visibilityStepper());
            const visibility = new VisibilityModal(this.raw);
            await sleep(50);
            await waitForElement(VISIBILITY_PAPER_BUTTONS_SELECTOR, visibility.raw);
            return visibility;
        }
    }

    class VideoRow {
        constructor(raw) {
            this.raw = raw;
        }

        get editDraftButton() {
            return waitForElement(DRAFT_BUTTON_SELECTOR, this.raw, 20);
        }

        async openDraft() {
            debugLog('focusing draft button');
            click(await this.editDraftButton);
            return new DraftModal(await waitForElement(DRAFT_MODAL_SELECTOR));
        }
    }

    function allVideos() {
        return [...document.querySelectorAll(VIDEO_ROW_SELECTOR)].map((el) => new VideoRow(el));
    }

    async function editableVideos() {
        let editable = [];
        for (let video of allVideos()) {
            if ((await video.editDraftButton) !== null) {
                editable = [...editable, video];
            }
        }
        return editable;
    }

    async function publishDrafts() {
        const videos = await editableVideos();
        debugLog(`found ${videos.length} videos`);
        debugLog('starting in 1000ms');
        await sleep(1000);

        for (let video of videos) {
            const draft = await video.openDraft();
            debugLog({draft});
            await draft.selectMadeForKids();
            const visibility = await draft.goToVisibility();
            await visibility.setVisibility();
            const dialog = await visibility.save();
            if (dialog) await dialog.close();
            await sleep(100);
        }
    }

    // ----------------------------------
    // SORTING STUFF
    // ----------------------------------
    const SORTING_MENU_BUTTON_SELECTOR = 'button';
    const SORTING_ITEM_MENU_SELECTOR = 'tp-yt-paper-listbox#items';
    const SORTING_ITEM_MENU_ITEM_SELECTOR = 'ytd-menu-service-item-renderer';
    const MOVE_TO_TOP_INDEX = 4;
    const MOVE_TO_BOTTOM_INDEX = 5;

    class SortingDialog {
        constructor(raw) {
            this.raw = raw;
        }

        async anyMenuItem() {
            const item = await waitForElement(SORTING_ITEM_MENU_ITEM_SELECTOR, this.raw);
            if (item === null) {
                throw new Error("could not locate any menu item");
            }
            return item;
        }

        menuItems() {
            return [...this.raw.querySelectorAll(SORTING_ITEM_MENU_ITEM_SELECTOR)];
        }

        async moveToTop() {
            click(this.menuItems()[MOVE_TO_TOP_INDEX]);
        }

        async moveToBottom() {
            click(this.menuItems()[MOVE_TO_BOTTOM_INDEX]);
        }
    }

    class PlaylistVideo {
        constructor(raw) {
            this.raw = raw;
        }

        get name() {
            return this.raw.querySelector('#video-title').textContent;
        }

        async dialog() {
            return this.raw.querySelector(SORTING_MENU_BUTTON_SELECTOR);
        }

        async openDialog() {
            click(await this.dialog());
            const dialog = new SortingDialog(await waitForElement(SORTING_ITEM_MENU_SELECTOR));
            await dialog.anyMenuItem();
            return dialog;
        }
    }

    async function playlistVideos() {
        return [...document.querySelectorAll('ytd-playlist-video-renderer')]
            .map((el) => new PlaylistVideo(el));
    }

    async function sortPlaylist() {
        debugLog('sorting playlist');
        const videos = await playlistVideos();
        debugLog(`found ${videos.length} videos`);
        videos.sort(SORTING_KEY);
        const videoNames = videos.map((v) => v.name);

        let index = 1;
        for (let name of videoNames) {
            debugLog({index, name});
            const video = videos.find((v) => v.name === name);
            const dialog = await video.openDialog();
            await dialog.moveToBottom();
            await sleep(1000);
            index += 1;
        }
    }

    // ----------------------------------
    // ENTRY POINT
    // ----------------------------------
    const run = ({
        'publish_drafts': publishDrafts,
        'sort_playlist': sortPlaylist,
    })[MODE];

    if (!run) throw new Error(`Unknown mode: ${MODE}`);
    run().catch((error) => console.error('Bulk edit stopped:', error));
})();
