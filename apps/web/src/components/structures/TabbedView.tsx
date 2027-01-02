/*
Copyright 2024 New Vector Ltd.
Copyright 2019, 2020 , 2024 The Matrix.org Foundation C.I.C.
Copyright 2019 New Vector Ltd
Copyright 2017 Travis Ralston

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import classNames from "classnames";
import { ArrowLeftIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import { AutoHideScrollbar } from "@element-hq/web-shared-components";

import { _t } from "../../languageHandler";
import AccessibleButton from "../views/elements/AccessibleButton";
import { PosthogScreenTracker, type ScreenName } from "../../PosthogTrackers";
import { type NonEmptyArray } from "../../@types/common";
import { RovingAccessibleButton, RovingTabIndexProvider } from "../../accessibility/RovingTabIndex";
import { useWindowWidth } from "../../hooks/useWindowWidth";
import { useIsPhone } from "../../telemat/phone";
import { usePhoneBack } from "../../telemat/phoneBack";

/**
 * Represents a tab for the TabbedView.
 */
export class Tab<T extends string> {
    /**
     * Creates a new tab.
     * @param {string} id The tab's ID.
     * @param {string} label The untranslated tab label.
     * @param {string|JSX.Element} icon An SVG element to use for the tab icon.
     * @param {JSX.Element} body The JSX for the tab container.
     * @param {string} screenName The screen name to report to Posthog.
     * @param {string} labelClassName Additional class to add to the tab label.
     */
    public constructor(
        public readonly id: T,
        public readonly label: TranslationKey,
        public readonly icon: JSX.Element | null,
        public readonly body: JSX.Element,
        public readonly screenName?: ScreenName,
        public readonly labelClassName?: string,
        /** Telemat: what tabs next to each other are about, as a heading above the first of them. */
        public readonly group?: string,
        /** Telemat: not listed, as it's opened from another tab. */
        public readonly isHidden = false,
    ) {}
}

export function useActiveTabWithDefault<T extends string>(
    tabs: NonEmptyArray<Tab<string>>,
    defaultTabID: T,
    initialTabID?: T,
): [T, (tabId: T) => void] {
    const [activeTabId, setActiveTabId] = React.useState(
        initialTabID && tabs.some((t) => t.id === initialTabID) ? initialTabID : defaultTabID,
    );

    return [activeTabId, setActiveTabId];
}

/**
 * Telemat: on a phone a settings dialog is two screens, the list of its tabs and the tab picked.
 */
export interface PhoneTabs {
    /** Whether the list of tabs is shown, rather than the active tab. */
    listOpen: boolean;
    setListOpen: (open: boolean) => void;
}

/** The two screens of a settings dialog on a phone, undefined on wider ones; starts with the list if startOnList. */
export function usePhoneTabs(startOnList: boolean): PhoneTabs | undefined {
    const isPhone = useIsPhone();
    const [listOpen, setListOpen] = React.useState(startOnList);
    // Straight at a tab, back closes the dialog instead.
    usePhoneBack(isPhone && startOnList && !listOpen, () => setListOpen(true));
    return isPhone ? { listOpen, setListOpen } : undefined;
}

export enum TabLocation {
    LEFT = "left",
    TOP = "top",
}

interface ITabPanelProps<T extends string> {
    tab: Tab<T>;
}

function domIDForTabID(tabId: string): string {
    return `mx_tabpanel_${tabId}`;
}

function TabPanel<T extends string>({ tab }: ITabPanelProps<T>): JSX.Element {
    return (
        <div
            className="mx_TabbedView_tabPanel"
            key={tab.id}
            id={domIDForTabID(tab.id)}
            aria-labelledby={`${domIDForTabID(tab.id)}_label`}
        >
            <AutoHideScrollbar className="mx_AutoHideScrollbar mx_TabbedView_tabPanelContent">
                {tab.body}
            </AutoHideScrollbar>
        </div>
    );
}

interface ITabLabelProps<T extends string> {
    tab: Tab<T>;
    isActive: boolean;
    showToolip: boolean;
    onClick: () => void;
}

function TabLabel<T extends string>({ tab, isActive, showToolip, onClick }: ITabLabelProps<T>): JSX.Element {
    const classes = classNames("mx_TabbedView_tabLabel", tab.labelClassName, {
        mx_TabbedView_tabLabel_active: isActive,
    });

    let tabIcon: JSX.Element | undefined;
    if (tab.icon) {
        tabIcon = tab.icon;
    }

    const id = domIDForTabID(tab.id);

    const label = _t(tab.label);
    return (
        <RovingAccessibleButton
            className={classes}
            onClick={onClick}
            data-testid={`settings-tab-${tab.id}`}
            role="tab"
            aria-selected={isActive}
            aria-controls={id}
            element="li"
            title={showToolip ? label : undefined}
            aria-labelledby={`${id}_label`}
        >
            {tabIcon}
            <span className="mx_TabbedView_tabLabel_text" id={`${id}_label`}>
                {label}
            </span>
        </RovingAccessibleButton>
    );
}

interface IProps<T extends string> {
    // An array of objects representign tabs that the tabbed view will display.
    tabs: NonEmptyArray<Tab<T>>;
    // The ID of the tab to show
    activeTabId: T;
    // The location of the tabs, dictating the layout of the TabbedView.
    tabLocation?: TabLocation;
    // A callback that is called when the active tab should change
    onChange: (tabId: T) => void;
    // The screen name to report to Posthog.
    screenName?: ScreenName;
    /**
     * If true, the layout of the tabbed view will be responsive to the viewport size (eg, just showing icons
     * instead of names of tabs).
     * Only applies if `tabLocation === TabLocation.LEFT`.
     * Default: false.
     */
    responsive?: boolean;
    /** Telemat: set to show either the list of tabs or the active tab, full width. See usePhoneTabs. */
    phoneTabs?: PhoneTabs;
}

/**
 * A tabbed view component. Given objects representing content with titles, displays
 * them in a tabbed view where the user can select which one of the items to view at once.
 */
export default function TabbedView<T extends string>(props: IProps<T>): JSX.Element {
    const tabLocation = props.tabLocation ?? TabLocation.LEFT;

    const getTabById = (id: T): Tab<T> | undefined => {
        return props.tabs.find((tab) => tab.id === id);
    };

    const windowWidth = useWindowWidth();

    const listed = props.tabs.filter((tab) => !tab.isHidden);
    const labels = listed.flatMap((tab, i) => [
        tab.group && tab.group !== listed[i - 1]?.group && (
            <li key={"tab_group_" + tab.group} className="mx_TabbedView_group" role="presentation">
                {tab.group}
            </li>
        ),
        <TabLabel
            key={"tab_label_" + tab.id}
            tab={tab}
            isActive={tab.id === props.activeTabId}
            onClick={() => {
                props.onChange(tab.id);
                props.phoneTabs?.setListOpen(false);
            }}
            // This should be the same as the the CSS breakpoint at which the tab labels are hidden
            showToolip={windowWidth < 1024 && tabLocation == TabLocation.LEFT && !props.phoneTabs}
        />,
    ]);
    const tab = getTabById(props.activeTabId);
    const panel = tab ? <TabPanel tab={tab} /> : null;

    const tabbedViewClasses = classNames({
        mx_TabbedView: true,
        mx_TabbedView_tabsOnLeft: tabLocation == TabLocation.LEFT,
        mx_TabbedView_tabsOnTop: tabLocation == TabLocation.TOP,
        mx_TabbedView_responsive: props.responsive && !props.phoneTabs,
        mx_TabbedView_phone: !!props.phoneTabs,
    });

    const screenName = tab?.screenName ?? props.screenName;

    return (
        <div className={tabbedViewClasses}>
            {screenName && <PosthogScreenTracker screenName={screenName} />}
            {props.phoneTabs && !props.phoneTabs.listOpen && (
                <AccessibleButton
                    className="mx_TabbedView_phoneBack"
                    aria-label={_t("action|back")}
                    onClick={() => props.phoneTabs?.setListOpen(true)}
                >
                    <ArrowLeftIcon />
                </AccessibleButton>
            )}
            {(!props.phoneTabs || props.phoneTabs.listOpen) && (
                <RovingTabIndexProvider
                    handleLoop
                    handleHomeEnd
                    handleLeftRight={tabLocation == TabLocation.TOP}
                    handleUpDown={tabLocation == TabLocation.LEFT}
                >
                    {({ onKeyDownHandler }) => (
                        <ul
                            className="mx_TabbedView_tabLabels"
                            role="tablist"
                            aria-orientation={tabLocation == TabLocation.LEFT ? "vertical" : "horizontal"}
                            onKeyDown={onKeyDownHandler}
                        >
                            {labels}
                        </ul>
                    )}
                </RovingTabIndexProvider>
            )}
            {!props.phoneTabs?.listOpen && panel}
        </div>
    );
}
