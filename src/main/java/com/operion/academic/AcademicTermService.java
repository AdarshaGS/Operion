package com.operion.academic;

import java.time.LocalDate;
import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.operion.common.InvalidRequestException;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearGuard;
import com.operion.organisation.AcademicYearRepository;

/** Terms are optional. Dates stay inside the year and never overlap; a closed year's terms are frozen. */
@Service
public class AcademicTermService {

	private final AcademicTermRepository termRepository;
	private final AcademicYearRepository academicYearRepository;

	public AcademicTermService(AcademicTermRepository termRepository, AcademicYearRepository academicYearRepository) {
		this.termRepository = termRepository;
		this.academicYearRepository = academicYearRepository;
	}

	@Transactional(readOnly = true)
	public List<AcademicTerm> list(Long yearId) {
		year(yearId);
		return termRepository.findByAcademicYearIdOrderBySequenceNo(yearId);
	}

	@Transactional
	public AcademicTerm create(Long yearId, String name, int sequenceNo, LocalDate startDate, LocalDate endDate) {
		AcademicYear year = year(yearId);
		AcademicYearGuard.requireOpen(year, "adding a term");
		validate(year, null, name, sequenceNo, startDate, endDate);
		return termRepository.save(new AcademicTerm(year, name.trim(), sequenceNo, startDate, endDate));
	}

	@Transactional
	public AcademicTerm update(Long yearId, Long termId, String name, int sequenceNo, LocalDate startDate, LocalDate endDate) {
		AcademicTerm term = term(yearId, termId);
		AcademicYearGuard.requireOpen(term.getAcademicYear(), "editing a term");
		validate(term.getAcademicYear(), termId, name, sequenceNo, startDate, endDate);
		term.update(name.trim(), sequenceNo, startDate, endDate);
		return termRepository.save(term);
	}

	@Transactional
	public void delete(Long yearId, Long termId) {
		AcademicTerm term = term(yearId, termId);
		AcademicYearGuard.requireOpen(term.getAcademicYear(), "deleting a term");
		if (termRepository.examCount(termId) > 0) {
			throw new IllegalStateException("Term " + term.getName() + " is used by an exam and cannot be deleted");
		}
		termRepository.delete(term);
	}

	private void validate(AcademicYear year, Long selfId, String name, int sequenceNo, LocalDate start, LocalDate end) {
		if (name == null || name.isBlank()) {
			throw new InvalidRequestException("A term name is required");
		}
		if (sequenceNo < 1) {
			throw new InvalidRequestException("The term sequence number must be 1 or more");
		}
		if (start == null || end == null) {
			throw new InvalidRequestException("A term needs a start and an end date");
		}
		if (end.isBefore(start)) {
			throw new InvalidRequestException("The term's start date must not be after its end date");
		}
		if (start.isBefore(year.getStartDate()) || end.isAfter(year.getEndDate())) {
			throw new InvalidRequestException("The term must fall within the academic year " + year.getName() + " ("
					+ year.getStartDate() + " to " + year.getEndDate() + ")");
		}
		long self = selfId == null ? -1L : selfId;
		if (termRepository.existsByAcademicYearIdAndSequenceNoAndIdNot(year.getId(), sequenceNo, self)) {
			throw new IllegalStateException("Another term in this year already has sequence number " + sequenceNo);
		}
		if (termRepository.existsByAcademicYearIdAndNameIgnoreCaseAndIdNot(year.getId(), name.trim(), self)) {
			throw new IllegalStateException("Another term in this year is already called " + name.trim());
		}
		for (AcademicTerm other : termRepository.findByAcademicYearIdOrderBySequenceNo(year.getId())) {
			if (!other.getId().equals(selfId) && !start.isAfter(other.getEndDate()) && !end.isBefore(other.getStartDate())) {
				throw new IllegalStateException("The dates overlap the term " + other.getName());
			}
		}
	}

	private AcademicYear year(Long yearId) {
		return academicYearRepository.findById(yearId).orElseThrow(() -> new IllegalArgumentException("No academic year with id " + yearId));
	}

	private AcademicTerm term(Long yearId, Long termId) {
		AcademicTerm term = termRepository.findById(termId).orElseThrow(() -> new IllegalArgumentException("No term with id " + termId));
		if (!term.getAcademicYear().getId().equals(yearId)) {
			throw new IllegalArgumentException("No term with id " + termId + " in academic year " + yearId);
		}
		return term;
	}
}
