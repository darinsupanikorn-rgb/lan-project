/// Pure arithmetic core. op: 0 add, 1 subtract, 2 multiply, 3 exact divide.
/// Return zero for malformed opcodes, invalid operands, or overflow.
#[no_mangle]
pub extern "C" fn calc(op: u32, a: u32, b: u32) -> u32 {
    match op {
        0 => a.checked_add(b).unwrap_or(0),
        1 => a.checked_sub(b).unwrap_or(0),
        2 => a.checked_mul(b).unwrap_or(0),
        3 if b != 0 && a % b == 0 => a / b,
        3 => 0,
        _ => 0,
    }
}

#[cfg(test)]
mod tests {
    use super::calc;
    #[test]
    fn arithmetic_operations() {
        assert_eq!(calc(0, 17, 8), 25);
        assert_eq!(calc(1, 17, 8), 9);
        assert_eq!(calc(2, 17, 8), 136);
        assert_eq!(calc(3, 144, 12), 12);
        assert_eq!(calc(9, 17, 8), 0);
        assert_eq!(calc(3, 1, 0), 0);
        assert_eq!(calc(1, 1, 2), 0);
        assert_eq!(calc(0, u32::MAX, 1), 0);
        assert_eq!(calc(2, u32::MAX, 2), 0);
    }
}
