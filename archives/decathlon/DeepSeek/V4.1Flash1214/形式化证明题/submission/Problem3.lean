import Mathlib.RingTheory.Polynomial.GaussLemma
import Mathlib.Analysis.Complex.Polynomial.Basic
import Mathlib.Analysis.SpecialFunctions.Complex.Arg
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Bounds
import Mathlib.Analysis.Real.Pi.Bounds
import Mathlib.Algebra.Order.Field.GeomSum
import Mathlib.Analysis.SpecificLimits.Basic

open Polynomial

private lemma re_pow_arg (z : ℂ) (hz : z ≠ 0) (j : ℕ) :
    (z ^ j).re = ‖z‖ ^ j * Real.cos (j * Complex.arg z) := by
  have hzrepr : z = (‖z‖ : ℂ) * Complex.exp (Complex.arg z * Complex.I) := by
    exact (Complex.norm_mul_exp_arg_mul_I z).symm
  conv_lhs => rw [hzrepr, mul_pow]
  have hpowexp : (Complex.exp (Complex.arg z * Complex.I)) ^ j
      = Complex.exp (((j : ℂ) * Complex.arg z) * Complex.I) := by
    rw [← Complex.exp_nat_mul]
    congr 1
    ring
  rw [hpowexp]
  have hcast : ((j : ℂ) * (Complex.arg z : ℂ)) =
      (((j : ℝ) * Complex.arg z : ℝ) : ℂ) := by
    norm_cast
  rw [hcast]
  have hreal : ((‖z‖ : ℂ) ^ j) = ((‖z‖ ^ j : ℝ) : ℂ) := by
    norm_cast
  rw [hreal]
  rw [Complex.mul_re, Complex.exp_ofReal_mul_I_re, Complex.exp_ofReal_mul_I_im,
    Complex.ofReal_re, Complex.ofReal_im]
  ring

private lemma re_inv_pow_arg (z : ℂ) (hz : z ≠ 0) (j : ℕ)
    (harg_ne : Complex.arg z ≠ Real.pi) :
    ((z⁻¹) ^ j).re = (‖z‖ ^ j)⁻¹ * Real.cos (j * Complex.arg z) := by
  have hzinv : z⁻¹ ≠ 0 := inv_ne_zero hz
  have harg_inv : Complex.arg z⁻¹ = -Complex.arg z := by
    rw [Complex.arg_inv]
    simp [harg_ne]
  rw [re_pow_arg (z⁻¹) hzinv j, harg_inv, norm_inv]
  have hcos : Real.cos ((j : ℝ) * -Complex.arg z) =
      Real.cos ((j : ℝ) * Complex.arg z) := by
    have : (j : ℝ) * -Complex.arg z = -((j : ℝ) * Complex.arg z) := by ring
    rw [this, Real.cos_neg]
  rw [hcos]
  simp [inv_pow]

-- A complex root of a digit polynomial cannot be within distance 1 of 10.
private lemma digit_root_far (f : ℤ[X])
    (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9) (hf : f ≠ 0)
    {z : ℂ} (hz : f.aeval z = 0) : 1 < ‖z - 10‖ := by
  by_contra hle
  push Not at hle
  have hzF : (f.map (Int.castRingHom ℂ)).eval z = 0 := by
    simpa [Polynomial.aeval_def, Polynomial.eval_map] using hz
  have hnear : ‖z - (10 : ℂ)‖ ≤ 1 := hle
  have hznorm_ge : (9 : ℝ) ≤ ‖z‖ := by
    have h10 : (10 : ℝ) ≤ ‖z‖ + ‖z - (10 : ℂ)‖ := by
      calc (10 : ℝ) = ‖(10 : ℂ)‖ := by norm_num
        _ = ‖z + ((10 : ℂ) - z)‖ := by ring_nf
        _ ≤ ‖z‖ + ‖(10 : ℂ) - z‖ := norm_add_le _ _
        _ = ‖z‖ + ‖z - (10 : ℂ)‖ := by rw [norm_sub_rev]
    linarith
  have hz0 : z ≠ 0 := by
    intro hz0
    rw [hz0] at hznorm_ge
    norm_num at hznorm_ge
  have hre_abs : |z.re - 10| ≤ 1 := by
    have := Complex.abs_re_le_norm (z - (10 : ℂ))
    simpa using this.trans hnear
  have hre_ge : (9 : ℝ) ≤ z.re := by
    have : -1 ≤ z.re - 10 := (abs_le.mp hre_abs).1
    linarith
  have hre_pos : 0 < z.re := by linarith
  have hsquare : (z.re - 10) ^ 2 + z.im ^ 2 ≤ 1 := by
    have hnormSq : Complex.normSq (z - (10 : ℂ)) ≤ 1 := by
      rw [← Complex.sq_norm]
      nlinarith [norm_nonneg (z - (10 : ℂ))]
    simpa [Complex.normSq_apply, Complex.sub_re, Complex.sub_im, sq] using hnormSq
  have hsqlin : z.re ^ 2 + z.im ^ 2 ≤ 20 * z.re - 99 := by
    nlinarith [hsquare]
  have hy_sq : 99 * z.im ^ 2 ≤ z.re ^ 2 := by
    nlinarith [hsqlin, sq_nonneg (10 * z.re - 99)]
  have h9abs : 9 * |z.im| ≤ z.re := by
    have h9sq : (9 * |z.im|) ^ 2 ≤ z.re ^ 2 := by
      rw [mul_pow, sq_abs]
      nlinarith [hy_sq]
    have h9nonneg : 0 ≤ 9 * |z.im| := by positivity
    have h1 := (sq_le_sq.mp h9sq)
    simpa [abs_of_nonneg h9nonneg, abs_of_pos hre_pos] using h1
  have hratio : |z.im / z.re| ≤ (1 : ℝ) / 9 := by
    rw [abs_div, abs_of_pos hre_pos, div_le_iff₀ hre_pos]
    nlinarith [h9abs]
  have harg_lt_half : |Complex.arg z| < Real.pi / 2 :=
    Complex.abs_arg_lt_pi_div_two_iff.mpr (Or.inl hre_pos)
  have harg_eq : Complex.arg z = Real.arctan (z.im / z.re) := by
    have hmem := abs_lt.mp harg_lt_half
    calc Complex.arg z = Real.arctan (Real.tan (Complex.arg z)) :=
          (Real.arctan_tan hmem.1 hmem.2).symm
      _ = Real.arctan (z.im / z.re) := by rw [Complex.tan_arg]
  have harg_abs : |Complex.arg z| ≤ (1 : ℝ) / 9 := by
    rw [harg_eq]
    exact (Real.abs_arctan_le_abs (x := z.im / z.re)).trans hratio
  have harg_ne_pi : Complex.arg z ≠ Real.pi := by
    intro h
    rw [h] at harg_lt_half
    rw [abs_of_pos Real.pi_pos] at harg_lt_half
    linarith [Real.pi_pos]
  have hcospos : ∀ j : ℕ, j ≤ 13 → 0 < Real.cos ((j : ℝ) * Complex.arg z) := by
    intro j hj
    have hlt : |(j : ℝ) * Complex.arg z| < Real.pi / 2 := by
      rw [abs_mul, abs_of_nonneg (by positivity : (0 : ℝ) ≤ j)]
      have hj' : (j : ℝ) ≤ 13 := by exact_mod_cast hj
      have hmul : (j : ℝ) * |Complex.arg z| ≤ 13 * ((1 : ℝ) / 9) := by gcongr
      have h13 : (13 : ℝ) / 9 < Real.pi / 2 := by
        have := Real.pi_gt_three
        linarith
      nlinarith
    exact Real.cos_pos_of_mem_Ioo (abs_lt.mp hlt)
  -- Expand the polynomial at z and divide by z ^ d.
  let d := f.natDegree
  have hdcoeff : f.coeff d ≠ 0 := by
    simpa [d, Polynomial.coeff_natDegree] using (Polynomial.leadingCoeff_ne_zero.mpr hf)
  have hdmap : (f.map (Int.castRingHom ℂ)).natDegree = d := by
    exact (Polynomial.natDegree_map_eq_of_injective (f := Int.castRingHom ℂ)
      (by exact Int.cast_injective) f).trans rfl
  have hsumC :
      ∑ i ∈ Finset.range (d + 1), ((f.coeff i : ℂ) * z ^ i) = 0 := by
    have h := hzF
    rw [Polynomial.eval_eq_sum_range' (by rw [hdmap]; exact Nat.lt_succ_self d)] at h
    convert h using 2
    simp [Polynomial.coeff_map]
  have hsum_inv :
      ∑ j ∈ Finset.range (d + 1),
        ((f.coeff (d - j) : ℂ) * (z⁻¹) ^ j) = 0 := by
    have h2 : (∑ i ∈ Finset.range (d + 1), ((f.coeff i : ℂ) * z ^ i)) *
        (z⁻¹) ^ d = 0 := by rw [hsumC, zero_mul]
    rw [Finset.sum_mul] at h2
    -- reflect the range and simplify each term
    refine Eq.trans ?_ h2
    rw [← Finset.sum_range_reflect
      (fun i => (f.coeff i : ℂ) * z ^ i * (z⁻¹) ^ d) (d + 1)]
    apply Finset.sum_congr rfl
    intro j hj
    rw [show d + 1 - 1 - j = d - j by omega]
    have hjle : j ≤ d := by
      simp only [Finset.mem_range] at hj
      omega
    have hterm : z ^ (d - j) * (z⁻¹) ^ d = (z⁻¹) ^ j := by
      calc
        z ^ (d - j) * (z⁻¹) ^ d
            = (z ^ d * (z ^ j)⁻¹) * (z ^ d)⁻¹ := by
                rw [pow_sub₀ z hz0 hjle, inv_pow]
        _ = (z ^ d * (z ^ d)⁻¹) * (z ^ j)⁻¹ := by ring
        _ = (z ^ j)⁻¹ := by
              rw [mul_inv_cancel₀ (pow_ne_zero d hz0), one_mul]
        _ = (z⁻¹) ^ j := by rw [inv_pow]
    calc
      (f.coeff (d - j) : ℂ) * (z⁻¹) ^ j
          = (f.coeff (d - j) : ℂ) * (z ^ (d - j) * (z⁻¹) ^ d) := by rw [hterm]
      _ = (f.coeff (d - j) : ℂ) * z ^ (d - j) * (z⁻¹) ^ d := by ring
  have hsum_real :
      ∑ j ∈ Finset.range (d + 1),
        (f.coeff (d - j) : ℝ) *
          ((‖z‖ ^ j)⁻¹ * Real.cos ((j : ℝ) * Complex.arg z)) = 0 := by
    have hre := congrArg Complex.re hsum_inv
    have hre' :
        (∑ j ∈ Finset.range (d + 1),
          (f.coeff (d - j) : ℝ) * ((z⁻¹) ^ j).re) = 0 := by
      simpa [Complex.re_sum, Complex.mul_re, Complex.ofReal_re, Complex.ofReal_im] using hre
    calc
      ∑ j ∈ Finset.range (d + 1),
          (f.coeff (d - j) : ℝ) *
            ((‖z‖ ^ j)⁻¹ * Real.cos ((j : ℝ) * Complex.arg z))
          = ∑ j ∈ Finset.range (d + 1),
              (f.coeff (d - j) : ℝ) * ((z⁻¹) ^ j).re := by
            apply Finset.sum_congr rfl
            intro j hj
            rw [re_inv_pow_arg z hz0 j harg_ne_pi]
      _ = 0 := hre'
  let term : ℕ → ℝ := fun j =>
    (f.coeff (d - j) : ℝ) *
      ((‖z‖ ^ j)⁻¹ * Real.cos ((j : ℝ) * Complex.arg z))
  have hterm_sum_zero : ∑ j ∈ Finset.range (d + 1), term j = 0 := by
    simpa [term] using hsum_real
  have hcoeff_nonneg : ∀ i, 0 ≤ (f.coeff i : ℝ) := by
    intro i
    exact_mod_cast (hdigit i).1
  have hcoeff_le : ∀ i, (f.coeff i : ℝ) ≤ 9 := by
    intro i
    exact_mod_cast (hdigit i).2
  have hρ_pos : 0 < ‖z‖ := by linarith [hznorm_ge]
  have hprefix_nonneg : ∀ j ∈ Finset.range 14, 0 ≤ term j := by
    intro j hj
    have hj13 : j ≤ 13 := by
      have : j < 14 := Finset.mem_range.mp hj
      omega
    have hcos := hcospos j hj13
    dsimp [term]
    exact mul_nonneg (hcoeff_nonneg _)
      (mul_nonneg (by positivity) (le_of_lt hcos))
  have had_int_pos : (0 : ℤ) < f.coeff d :=
    lt_of_le_of_ne (hdigit d).1 (Ne.symm hdcoeff)
  have had_pos : 0 < (f.coeff d : ℝ) := by exact_mod_cast had_int_pos
  have had_ge1 : (1 : ℝ) ≤ (f.coeff d : ℝ) := by
    have h1 : (1 : ℤ) ≤ f.coeff d := by omega
    exact_mod_cast h1
  have hterm0_eq : term 0 = (f.coeff d : ℝ) := by
    dsimp [term]
    simp
  have hprefix_ge : (f.coeff d : ℝ) ≤ ∑ j ∈ Finset.range 14, term j := by
    have hsingle := Finset.single_le_sum hprefix_nonneg
      (Finset.mem_range.mpr (by norm_num : 0 < 14))
    linarith [hterm0_eq]
  by_cases hsmall : d + 1 ≤ 14
  · have hnonneg_all : ∀ j ∈ Finset.range (d + 1), 0 ≤ term j := by
      intro j hj
      exact hprefix_nonneg j (Finset.mem_range.mpr
        (lt_of_lt_of_le (Finset.mem_range.mp hj) hsmall))
    have hsum_pos : 0 < ∑ j ∈ Finset.range (d + 1), term j := by
      have hsingle := Finset.single_le_sum hnonneg_all
        (Finset.mem_range.mpr (Nat.succ_pos d))
      have ht0 : term 0 = (f.coeff d : ℝ) := hterm0_eq
      linarith
    linarith [hterm_sum_zero]
  · have hge14 : 14 ≤ d + 1 := by omega
    have hsplit : ∑ j ∈ Finset.range (d + 1), term j =
        (∑ j ∈ Finset.range 14, term j) +
          (∑ k ∈ Finset.range (d + 1 - 14), term (14 + k)) := by
      have hlen : 14 + (d + 1 - 14) = d + 1 := by omega
      conv_lhs => rw [← hlen]
      rw [Finset.sum_range_add]
    let tailTerm : ℕ → ℝ := fun k =>
      (f.coeff (d - (14 + k)) : ℝ) * (‖z‖ ^ (14 + k))⁻¹
    have hsuffix_lower :
        - (∑ k ∈ Finset.range (d + 1 - 14), tailTerm k) ≤
          ∑ k ∈ Finset.range (d + 1 - 14), term (14 + k) := by
      rw [← Finset.sum_neg_distrib]
      apply Finset.sum_le_sum
      intro k hk
      have hcosneg : -1 ≤ Real.cos (((14 + k : ℕ) : ℝ) * Complex.arg z) :=
        Real.neg_one_le_cos _
      have ha := hcoeff_nonneg (d - (14 + k))
      have hinv : 0 ≤ (‖z‖ ^ (14 + k))⁻¹ := by positivity
      have hmul1 : (‖z‖ ^ (14 + k))⁻¹ * (-1) ≤
          (‖z‖ ^ (14 + k))⁻¹ *
            Real.cos (((14 + k : ℕ) : ℝ) * Complex.arg z) :=
        mul_le_mul_of_nonneg_left hcosneg hinv
      have hmul2 := mul_le_mul_of_nonneg_left hmul1 ha
      dsimp [tailTerm, term]
      nlinarith [hmul2]
    have htail_upper : ∑ k ∈ Finset.range (d + 1 - 14), tailTerm k < 1 := by
      have hstep : ∀ k ∈ Finset.range (d + 1 - 14),
          tailTerm k ≤ 9 * ((1 : ℝ) / 2) ^ (14 + k) := by
        intro k hk
        have ha := hcoeff_le (d - (14 + k))
        have hinv_le : (‖z‖ ^ (14 + k))⁻¹ ≤
            ((1 : ℝ) / 2) ^ (14 + k) := by
          have hpow : (2 : ℝ) ^ (14 + k) ≤ ‖z‖ ^ (14 + k) := by
            have h2z : (2 : ℝ) ≤ ‖z‖ := by linarith [hznorm_ge]
            exact pow_le_pow_left₀ (by norm_num : (0 : ℝ) ≤ 2) h2z (14 + k)
          have hinv := (inv_le_inv₀ (pow_pos hρ_pos (14 + k))
            (pow_pos (by norm_num : (0 : ℝ) < 2) (14 + k))).mpr hpow
          simpa [one_div, inv_pow] using hinv
        have hinv_nonneg : 0 ≤ (‖z‖ ^ (14 + k))⁻¹ := by positivity
        have hm := mul_le_mul ha hinv_le hinv_nonneg (by norm_num : (0 : ℝ) ≤ 9)
        simpa [tailTerm] using hm
      have hsum_le :
          ∑ k ∈ Finset.range (d + 1 - 14), tailTerm k ≤
            ∑ k ∈ Finset.range (d + 1 - 14),
              9 * ((1 : ℝ) / 2) ^ (14 + k) :=
        Finset.sum_le_sum hstep
      have hgeom :
          ∑ k ∈ Finset.range (d + 1 - 14),
              9 * ((1 : ℝ) / 2) ^ (14 + k) =
            9 * ((1 : ℝ) / 2) ^ 14 *
              ∑ k ∈ Finset.range (d + 1 - 14), ((1 : ℝ) / 2) ^ k := by
        rw [Finset.mul_sum]
        apply Finset.sum_congr rfl
        intro k hk
        rw [pow_add]
        ring
      have hgeom_le :
          9 * ((1 : ℝ) / 2) ^ 14 *
              ∑ k ∈ Finset.range (d + 1 - 14), ((1 : ℝ) / 2) ^ k ≤
            9 * ((1 : ℝ) / 2) ^ 14 * 2 := by
        exact mul_le_mul_of_nonneg_left
          (sum_geometric_two_le (d + 1 - 14)) (by positivity)
      have hbound := hsum_le.trans (hgeom ▸ hgeom_le)
      have hnum : (9 : ℝ) * ((1 : ℝ) / 2) ^ 14 * 2 < 1 := by norm_num
      linarith
    have htail_lt_ad : ∑ k ∈ Finset.range (d + 1 - 14), tailTerm k <
        (f.coeff d : ℝ) := by linarith
    have htotal_pos : 0 < ∑ j ∈ Finset.range (d + 1), term j := by
      rw [hsplit]
      linarith [hprefix_ge, hsuffix_lower, htail_lt_ad]
    linarith [hterm_sum_zero]

private lemma multiset_prod_gt_one {s : Multiset ℝ} (hs : s ≠ 0)
    (h : ∀ x ∈ s, 1 < x) : 1 < s.prod := by
  induction s using Multiset.induction with
  | empty => exact (hs rfl).elim
  | cons a s ih =>
      have ha : 1 < a := h a (Multiset.mem_cons_self a s)
      have hmem : ∀ x ∈ s, 1 < x := fun x hx => h x (Multiset.mem_cons_of_mem hx)
      by_cases hse : s = 0
      · subst s
        simpa using ha
      · have hsprod : 1 < s.prod := ih hse hmem
        have hpos : 0 < s.prod := by linarith
        calc
          (1 : ℝ) = 1 * 1 := by ring
          _ < a * s.prod := by
                exact mul_lt_mul_of_pos ha hsprod (by norm_num) hpos
          _ = (a ::ₘ s).prod := by rw [Multiset.prod_cons]

-- A nonconstant divisor of a digit polynomial has evaluation of norm > 1 at 10.
private lemma divisor_eval_norm_gt_one (f a : ℤ[X])
    (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9) (hf : f ≠ 0)
    (hdiv : a ∣ f) (ha0 : a ≠ 0) (hdeg : a.natDegree ≠ 0) :
    1 < ‖(a.map (Int.castRingHom ℂ)).eval (10 : ℂ)‖ := by
  rcases hdiv with ⟨b, rfl⟩
  let A : ℂ[X] := a.map (Int.castRingHom ℂ)
  have hA0 : A ≠ 0 := by
    exact (Polynomial.map_ne_zero_iff (f := Int.castRingHom ℂ)
      (by exact Int.cast_injective)).mpr ha0
  have hAdeg_pos : 0 < A.natDegree := by
    have hdegmap : A.natDegree = a.natDegree := by
      exact Polynomial.natDegree_map_eq_of_injective (f := Int.castRingHom ℂ)
        (by exact Int.cast_injective) a
    omega
  have hsplits : A.Splits := IsAlgClosed.splits A
  have hrootcard : A.roots.card = A.natDegree := hsplits.natDegree_eq_card_roots.symm
  have hroots_ne : A.roots ≠ 0 := by
    intro hzero
    rw [hzero] at hrootcard
    simp at hrootcard
    omega
  -- The leading coefficient has norm at least one.
  have hlc_map : A.leadingCoeff = (a.leadingCoeff : ℂ) := by
    dsimp [A]
    exact Polynomial.leadingCoeff_map_of_injective (f := Int.castRingHom ℂ)
      (by exact Int.cast_injective) a
  have halc_ne : a.leadingCoeff ≠ 0 := by
    exact Polynomial.leadingCoeff_ne_zero.mpr ha0
  have halc_abs_ge : (1 : ℤ) ≤ |a.leadingCoeff| := by
    have hpos : 0 < |a.leadingCoeff| := abs_pos.mpr halc_ne
    omega
  have hlc_ge_one : 1 ≤ ‖A.leadingCoeff‖ := by
    rw [hlc_map, Complex.norm_intCast, ← Int.cast_abs]
    exact_mod_cast halc_abs_ge
  have hroots_far : ∀ α ∈ A.roots, 1 < ‖(10 : ℂ) - α‖ := by
    intro α hαmem
    have hαroot : A.eval α = 0 := (Polynomial.mem_roots hA0).mp hαmem
    have hFα : ((a * b).map (Int.castRingHom ℂ)).eval α = 0 := by
      rw [Polynomial.map_mul, Polynomial.eval_mul]
      dsimp [A] at hαroot
      rw [hαroot, zero_mul]
    have hfabα : (a * b).aeval α = 0 := by
      simpa [Polynomial.aeval_def, Polynomial.eval_map] using hFα
    have hfar := digit_root_far (a * b) hdigit hf hfabα
    simpa [norm_sub_rev] using hfar
  have hmap_ne : (A.roots.map (fun α : ℂ => ‖(10 : ℂ) - α‖)) ≠ 0 := by
    simpa [Multiset.map_eq_zero] using hroots_ne
  have hprod_gt :
      1 < (A.roots.map (fun α : ℂ => ‖(10 : ℂ) - α‖)).prod := by
    apply multiset_prod_gt_one hmap_ne
    intro x hx
    rw [Multiset.mem_map] at hx
    rcases hx with ⟨α, hαmem, rfl⟩
    exact hroots_far α hαmem
  have heval_norm : ‖A.eval (10 : ℂ)‖ =
      ‖A.leadingCoeff‖ *
        (A.roots.map (fun α : ℂ => ‖(10 : ℂ) - α‖)).prod := by
    have h := congrArg norm (hsplits.eval_eq_prod_roots (10 : ℂ))
    rw [norm_mul, Multiset.norm_prod] at h
    simpa [Multiset.map_map] using h
  have hprod_pos : 0 < (A.roots.map
      (fun α : ℂ => ‖(10 : ℂ) - α‖)).prod := by linarith
  have hlead_pos : 0 < ‖A.leadingCoeff‖ := by linarith
  have hRHS_gt : 1 < ‖A.leadingCoeff‖ *
      (A.roots.map (fun α : ℂ => ‖(10 : ℂ) - α‖)).prod := by
    have h1 : (1 : ℝ) * (A.roots.map
        (fun α : ℂ => ‖(10 : ℂ) - α‖)).prod ≤ ‖A.leadingCoeff‖ *
          (A.roots.map (fun α : ℂ => ‖(10 : ℂ) - α‖)).prod :=
      mul_le_mul_of_nonneg_right hlc_ge_one (by linarith)
    linarith
  rw [heval_norm]
  exact hRHS_gt

private lemma factor_isUnit_of_eval_isUnit (f a : ℤ[X])
    (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9) (hf : f ≠ 0)
    (hdiv : a ∣ f) (ha : IsUnit (a.eval 10)) : IsUnit a := by
  have ha0 : a ≠ 0 := by
    intro hzero
    apply ha.ne_zero
    simp [hzero]
  by_cases hdeg : a.natDegree = 0
  · have hc : Polynomial.eval (10 : ℤ) a = a.coeff 0 := by
      conv_lhs => rw [Polynomial.eq_C_of_natDegree_eq_zero hdeg]
      rw [Polynomial.eval_C]
    have ha' : IsUnit (a.coeff 0) := hc ▸ ha
    rw [Polynomial.eq_C_of_natDegree_eq_zero hdeg]
    exact Polynomial.isUnit_C.mpr ha'
  · exfalso
    have hgt := divisor_eval_norm_gt_one f a hdigit hf hdiv ha0 hdeg
    have hAeval : (a.map (Int.castRingHom ℂ)).eval (10 : ℂ) =
        ((Polynomial.eval (10 : ℤ) a : ℤ) : ℂ) := by
      rw [Polynomial.eval_map]
      have h := Polynomial.eval₂_at_apply (p := a) (f := Int.castRingHom ℂ) (r := (10 : ℤ))
      simpa using h
    have hnorm : ‖(a.map (Int.castRingHom ℂ)).eval (10 : ℂ)‖ = 1 := by
      rw [hAeval]
      have hAbs : |Polynomial.eval (10 : ℤ) a| = (1 : ℤ) :=
        Int.isUnit_iff_abs_eq.mp ha
      rw [Complex.norm_intCast, ← Int.cast_abs, hAbs]
      norm_num
    linarith

open Polynomial in
theorem problem3 (f : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9)
    (hp : Prime (f.eval 10)) : Irreducible f := by
  have hf : f ≠ 0 := by
    intro h
    apply hp.ne_zero
    simp [h]
  have hfnotunit : ¬ IsUnit f := by
    intro hu
    apply hp.not_isUnit
    have := hu.map (Polynomial.evalRingHom (10 : ℤ))
    simpa [Polynomial.coe_evalRingHom] using this
  refine irreducible_iff.mpr ⟨hfnotunit, ?_⟩
  intro a b hfab
  have heval : f.eval 10 = a.eval 10 * b.eval 10 := by
    rw [hfab, Polynomial.eval_mul]
  have hIrr : Irreducible (f.eval 10) := hp.irreducible
  have hunit : IsUnit (a.eval 10) ∨ IsUnit (b.eval 10) :=
    hIrr.isUnit_or_isUnit heval
  rcases hunit with ha | hb
  · left
    exact factor_isUnit_of_eval_isUnit f a hdigit hf ⟨b, hfab⟩ ha
  · right
    exact factor_isUnit_of_eval_isUnit f b hdigit hf
      ⟨a, by rw [hfab, mul_comm]⟩ hb
