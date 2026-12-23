import Mathlib.Analysis.Complex.Polynomial.Basic
import Mathlib.Analysis.Complex.Norm
import Mathlib.Algebra.Field.GeomSum
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

open Polynomial Finset

lemma no_root_near_ten (f : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9)
    (hdeg : 1 ≤ f.natDegree) (z : ℂ) (hz : ‖(10 : ℂ) - z‖ ≤ 1) :
    (f.map (Int.castRingHom ℂ)).eval z ≠ 0 := by
  intro h0
  have hre : (9 : ℝ) ≤ z.re := by
    have h1 := Complex.abs_re_le_norm ((10 : ℂ) - z)
    have h2 : ((10 : ℂ) - z).re = 10 - z.re := by simp
    rw [h2] at h1
    have h3 := (abs_le.mp (h1.trans hz)).2
    linarith
  have hnz : (9 : ℝ) ≤ ‖z‖ := hre.trans (Complex.re_le_norm z)
  obtain ⟨m, hm⟩ : ∃ m, f.natDegree = m + 1 := ⟨f.natDegree - 1, by omega⟩
  have hlead : 1 ≤ f.coeff (m + 1) := by
    have h1 : f ≠ 0 := by
      intro h
      rw [h, natDegree_zero] at hdeg
      omega
    have h2 : f.coeff (m + 1) ≠ 0 := by
      rw [← hm]
      exact leadingCoeff_ne_zero.mpr h1
    have h3 := (hdigit (m + 1)).1
    omega
  have hinj : Function.Injective (Int.castRingHom ℂ) := (Int.castRingHom ℂ).injective_int
  have heval : (f.map (Int.castRingHom ℂ)).eval z
      = ∑ i ∈ range (m + 2), (f.coeff i : ℂ) * z ^ i := by
    rw [eval_eq_sum_range, natDegree_map_eq_of_injective hinj, hm]
    simp
  rw [heval, sum_range_succ, sum_range_succ, add_assoc] at h0
  set S := ∑ i ∈ range m, (f.coeff i : ℂ) * z ^ i with hS
  set T := (f.coeff m : ℂ) * z ^ m + (f.coeff (m + 1) : ℂ) * z ^ (m + 1) with hT
  have hST : ‖T‖ = ‖S‖ := by
    have : T = -S := by linear_combination h0
    rw [this, norm_neg]
  have hTlow : 9 * ‖z‖ ^ m ≤ ‖T‖ := by
    have h1 : T = z ^ m * ((f.coeff (m + 1) : ℂ) * z + (f.coeff m : ℂ)) := by
      rw [hT, pow_succ]
      ring
    have h2 : (9 : ℝ) ≤ ‖(f.coeff (m + 1) : ℂ) * z + (f.coeff m : ℂ)‖ := by
      refine le_trans ?_ (Complex.re_le_norm _)
      have h3 : ((f.coeff (m + 1) : ℂ) * z + (f.coeff m : ℂ)).re
          = (f.coeff (m + 1) : ℝ) * z.re + (f.coeff m : ℝ) := by
        simp [Complex.mul_re]
      rw [h3]
      have h4 : (1 : ℝ) ≤ (f.coeff (m + 1) : ℝ) := by exact_mod_cast hlead
      have h5 : (0 : ℝ) ≤ (f.coeff m : ℝ) := by exact_mod_cast (hdigit m).1
      nlinarith
    rw [h1, norm_mul, norm_pow, mul_comm (9 : ℝ)]
    exact mul_le_mul_of_nonneg_left h2 (by positivity)
  have hSup : ‖S‖ ≤ 9 * ∑ i ∈ range m, ‖z‖ ^ i := by
    rw [mul_sum]
    refine le_trans (norm_sum_le _ _) (sum_le_sum fun i _ => ?_)
    rw [norm_mul, norm_pow, Complex.norm_intCast]
    refine mul_le_mul_of_nonneg_right ?_ (by positivity)
    rw [abs_of_nonneg (by exact_mod_cast (hdigit i).1)]
    exact_mod_cast (hdigit i).2
  have hgeom := geom_sum_mul ‖z‖ m
  have hsum0 : (0 : ℝ) ≤ ∑ i ∈ range m, ‖z‖ ^ i := sum_nonneg fun i _ => by positivity
  have h8 : (∑ i ∈ range m, ‖z‖ ^ i) * 8 ≤ (∑ i ∈ range m, ‖z‖ ^ i) * (‖z‖ - 1) :=
    mul_le_mul_of_nonneg_left (by linarith) hsum0
  have hpow : (0 : ℝ) < ‖z‖ ^ m := pow_pos (by linarith) _
  linarith

open Polynomial in
theorem problem3 (f : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9)
    (hp : Prime (f.eval 10)) : Irreducible f := by
  have key : ∀ g h : ℤ[X], f = g * h → IsUnit (g.eval 10) → IsUnit g := by
    intro g h hfgh hu
    have hf0 : f ≠ 0 := by
      intro hf
      rw [hf, eval_zero] at hp
      exact hp.ne_zero rfl
    have hg0 : g ≠ 0 := by
      intro hg
      exact hf0 (by rw [hfgh, hg, zero_mul])
    have hh0 : h ≠ 0 := by
      intro hh
      exact hf0 (by rw [hfgh, hh, mul_zero])
    have hgdeg : g.natDegree = 0 := by
      by_contra hd
      have hfdeg : 1 ≤ f.natDegree := by
        rw [hfgh, natDegree_mul hg0 hh0]
        omega
      set G := g.map (Int.castRingHom ℂ) with hG
      have hinj : Function.Injective (Int.castRingHom ℂ) := (Int.castRingHom ℂ).injective_int
      have hGdeg : G.natDegree = g.natDegree := natDegree_map_eq_of_injective hinj g
      have hsplit := IsAlgClosed.splits G
      have hroots : G.roots.card = G.natDegree := hsplit.natDegree_eq_card_roots.symm
      have hfar : ∀ a ∈ G.roots, 1 < ‖(10 : ℂ) - a‖ := by
        intro a ha
        by_contra hle
        push Not at hle
        apply no_root_near_ten f hdigit hfdeg a hle
        have := (mem_roots'.mp ha).2
        rw [hfgh, Polynomial.map_mul, eval_mul, ← hG, this.eq_zero, zero_mul]
      have hprod : G.eval 10 = G.leadingCoeff * (G.roots.map (fun a => (10 : ℂ) - a)).prod := by
        conv_lhs => rw [hsplit.eq_prod_roots]
        rw [eval_mul, eval_C, eval_multiset_prod, Multiset.map_map]
        congr 2
        refine Multiset.map_congr rfl fun a _ => ?_
        simp
      have hlead : (1 : ℝ) ≤ ‖G.leadingCoeff‖ := by
        rw [hG, leadingCoeff_map_of_injective hinj]
        rw [eq_intCast, Complex.norm_intCast]
        have : g.leadingCoeff ≠ 0 := leadingCoeff_ne_zero.mpr hg0
        exact_mod_cast Int.one_le_abs this
      have hbig : 1 < ‖(G.roots.map (fun a => (10 : ℂ) - a)).prod‖ := by
        have hne : G.roots ≠ 0 := by
          intro h
          rw [h, Multiset.card_zero] at hroots
          omega
        obtain ⟨a, ha⟩ := Multiset.exists_mem_of_ne_zero hne
        obtain ⟨t, ht⟩ := Multiset.exists_cons_of_mem ha
        have hge : ∀ s : Multiset ℂ, (∀ b ∈ s, b ∈ G.roots) →
            1 ≤ ‖(s.map (fun a => (10 : ℂ) - a)).prod‖ := by
          intro s
          induction s using Multiset.induction with
          | empty => simp
          | cons b s ih =>
            intro hs
            rw [Multiset.map_cons, Multiset.prod_cons, norm_mul]
            exact one_le_mul_of_one_le_of_one_le
              (hfar b (hs b (Multiset.mem_cons_self _ _))).le
              (ih fun c hc => hs c (Multiset.mem_cons_of_mem hc))
        have h1 := hge t (fun b hb => by rw [ht]; exact Multiset.mem_cons_of_mem hb)
        rw [ht, Multiset.map_cons, Multiset.prod_cons, norm_mul]
        exact one_lt_mul_of_lt_of_le (hfar a ha) h1
      have hnorm : 1 < ‖G.eval 10‖ := by
        rw [hprod, norm_mul]
        exact one_lt_mul_of_le_of_lt hlead hbig
      have hcast : G.eval 10 = ((g.eval 10 : ℤ) : ℂ) := by
        have := eval_intCast_map (Int.castRingHom ℂ) g 10
        simpa [hG] using this
      rw [hcast, Complex.norm_intCast] at hnorm
      rcases Int.isUnit_iff.mp hu with h | h <;> rw [h] at hnorm <;> norm_num at hnorm
    obtain ⟨c, hc⟩ := natDegree_eq_zero.mp hgdeg
    rw [← hc, eval_C] at hu
    rw [← hc]
    exact isUnit_C.mpr hu
  refine ⟨?_, ?_⟩
  · intro hu
    exact hp.not_unit (hu.map (evalRingHom (10 : ℤ)))
  · intro g h hfgh
    have heq : f.eval 10 = g.eval 10 * h.eval 10 := by rw [hfgh, eval_mul]
    rcases hp.irreducible.isUnit_or_isUnit heq with hu | hu
    · exact Or.inl (key g h hfgh hu)
    · exact Or.inr (key h g (by rw [hfgh, mul_comm]) hu)
