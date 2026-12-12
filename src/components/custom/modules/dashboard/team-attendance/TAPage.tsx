"use client";
import React from 'react';
import { TeamAttendanceDataProvider } from './TeamAttendanceDataProvider';
import EmployeeCard from './EmployeeCard';
import LeaveAnalyticsCard from './LeaveAnalyticsCard';
import ViolationsCard from './ViolationsCard';
import WeeklyViolationSummary from './WeeklyViolationSummary';
import TeamReportCard from './TeamReportCard';
import TeamEmployeeFilterBar from './TeamEmployeeFilterBar';
import TeamLeaveWidget from './TeamLeaveWidget';

function TeamAttendancePage() {
    return (
        <TeamAttendanceDataProvider>
            <div className='flex flex-col gap-4'>
                {/* Team Employee Filter (CHX-04) */}
                <TeamEmployeeFilterBar />

                {/* Employee Attendance Section */}
                <div className="widget-group-1 flex justify-between gap-4">
                    <div className="card-widget w-full h-auto flex flex-col gap-4">
                        <EmployeeCard />
                    </div>
                </div>
                
                {/* Weekly Violations + Leave Analytics */}
                <div className="grid grid-cols-1 lg:grid-cols-[55%_45%] gap-4 items-stretch">
                    <WeeklyViolationSummary />
                    <LeaveAnalyticsCard />
                </div>

                {/* Team Leave: who is off, when, and request status (CHX-07) */}
                <TeamLeaveWidget />

                {/* Violations Section */}
                <div className="widget-group-3 flex justify-between gap-4">
                    <div className="card-widget max-w-[100%] w-full h-auto flex flex-col gap-4">
                        <ViolationsCard />
                    </div>
                </div>

                <TeamReportCard />
            </div>
        </TeamAttendanceDataProvider>
    );
}

export default TeamAttendancePage;